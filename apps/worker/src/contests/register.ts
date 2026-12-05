/**
 * Registering a contest from a rules document (004 research R7; 008 draft/publish; 011 Bingo seed).
 * 024 moved this here from the refdata CLI so `contest register`, `admin contest draft|publish`
 * and the site's organiser page share one implementation (constitution VI). Refusals carry the
 * command line's wording; validation errors come back in `details.errors`.
 */
import { uploadsCloseAt } from '@worked-all/refdata';
import { checkSecrets, rulesHash, secretFingerprint, validateContest, type SecretsFile, type ValidationResult } from '@worked-all/rules-engine';

type ValidationIssue = ValidationResult['warnings'][number];
import { codes } from '../http/errors.js';
import { auditStmt } from '../refdata/audit.js';
import { registerContest } from '../refdata/contest-policy.js';
import type { RefStore } from '../refdata/d1-store.js';
import { loadSecretRows, secretsStmts, unmatchedCommitments } from './secrets.js';
import { seedStatement } from './seed.js';
import { getContest, putContestStmt, refdataStatus, type ContestStatus } from './store.js';

export const REGISTER_STATUSES: readonly ContestStatus[] = ['draft', 'published', 'open', 'closed'];

export interface Registered {
  id: string;
  title: string;
  status: ContestStatus;
  rulesHash: string;
  warnings: ValidationIssue[];
}

const refused = (message: string, details: Record<string, unknown> = {}) => codes.fail('ORGANISER_REFUSED', message, { reason: 'invalid', ...details });

/**
 * Validates `doc` and writes the registry, 003's policy, a Bingo seed when due, and the audit row.
 * 023 (ADR-0024): `secrets` is a contest's parsed secrets file, checked against its commitments and
 * stored after the contest row; without one, the stored secrets must already match. Publishing needs
 * the bonuses drawn. Nothing secret appears in a refusal.
 */
export async function registerContestDocument(
  store: RefStore,
  input: { doc: unknown; status: ContestStatus; actor: string; reason: string; now: number; secrets?: unknown },
): Promise<Registered> {
  const { status, now } = input;
  const v = validateContest(input.doc);
  if (!v.ok) throw refused(['The rules document has errors:', ...v.errors.map((i) => `  ${i.code} ${i.path}: ${i.message}`)].join('\n'), { errors: v.errors });
  const contest = v.contest;
  const hash = await rulesHash(contest);
  const db = store.db;
  const existing = await getContest(db, contest.id);
  // 007 (FR-003, FR-018): a contest in judging or final keeps its status and rules; judges use
  // `npm run results -- adjust` (or a correction once final).
  if (existing && (existing.row.status === 'judging' || existing.row.status === 'final'))
    throw refused(`Contest ${contest.id} is ${existing.row.status}; it can't be registered again. Use npm run results -- adjust (or correct, once final).`);
  if (existing && existing.row.rules_hash !== hash && !['draft', 'published'].includes(existing.row.status))
    throw refused(
      `Contest ${contest.id} is ${existing.row.status}; its rules can't be replaced here. Changing them is an audited rules amendment (feature 007).`,
    );
  // 011 (ADR-0018): publishing a Bingo contest creates its seed and freezes the draw set, once.
  // A country-file draw set needs a country file: refuse before anything is written.
  const vs = contest.entity.validSet;
  if (status !== 'draft' && contest.bingo && vs && 'countryFile' in vs && !(await store.latestVersion()))
    throw refused(`Contest ${contest.id}'s Bingo cards draw from the country file, and none is imported yet. Import one first: country import <file>`);
  let secrets: D1PreparedStatement[] = [];
  const secretWarnings: ValidationIssue[] = [];
  if (input.secrets !== undefined && !contest.secretBonuses) throw refused(`Contest ${contest.id} has no "secretBonuses", so it takes no secrets file.`);
  if (contest.secretBonuses) {
    const commitments = contest.secretBonuses.commitments;
    if (status !== 'draft' && !commitments.length)
      throw refused(
        `SECRETS_MISSING: contest ${contest.id}'s secret bonuses haven't been drawn yet (npm run admin -- contest bonuses draw), so it can't be ${status}.`,
      );
    if (input.secrets !== undefined) {
      const problems = await checkSecrets(contest, input.secrets);
      const errors = problems.filter((x) => x.severity === 'error');
      if (errors.length)
        throw refused(
          ["The secrets file doesn't match the contest:", ...errors.map((x) => `  ${x.code}${x.scope ? ` (${x.scope})` : ''}: ${x.message}`)].join('\n'),
          {
            errors: errors.map(({ code, scope }) => ({ code, scope })),
          },
        );
      for (const w of problems)
        secretWarnings.push({ severity: 'warning', code: w.code, path: w.scope ? `/secretBonuses/${w.scope}` : '/secretBonuses', message: w.message });
      const f = input.secrets as SecretsFile;
      secrets = secretsStmts(db, contest.id, await Promise.all(f.scopes.map(async (x) => ({ ...x, fingerprint: await secretFingerprint(f.contest, x) }))), now);
    } else if (commitments.length) {
      const missing = unmatchedCommitments(contest, await loadSecretRows(db, contest.id));
      if (missing.length)
        throw refused(
          `SECRETS_MISSING: contest ${contest.id} commits to secret bonuses for ${missing.join(', ')}, but they aren't stored. Register it with --secrets <file>.`,
        );
    }
  }
  let seed: D1PreparedStatement | null = null;
  await registerContest(store, { contest, status: refdataStatus(status), now });
  if (status !== 'draft' && contest.bingo)
    try {
      seed = await seedStatement(db, store, contest, now);
    } catch (e) {
      throw refused(`Contest ${contest.id}'s Bingo cards can't be drawn yet: ${e instanceof Error ? e.message : String(e)}`);
    }
  await store.batch([
    putContestStmt(db, {
      id: contest.id,
      title: contest.title,
      status,
      rulesJson: JSON.stringify(contest),
      rulesHash: hash,
      startsAt: Date.parse(contest.period.start) / 1000,
      endsAt: Date.parse(contest.period.end) / 1000,
      uploadsCloseAt: uploadsCloseAt(contest),
      now,
    }),
    ...(seed ? [seed] : []),
    ...secrets,
    auditStmt(store, {
      at: now,
      actor: input.actor,
      action: 'contest.register',
      target: contest.id,
      reason: input.reason,
      detail: { status, rulesHash: hash, ...(secrets.length ? { secrets: 'stored' } : {}) },
    }),
  ]);
  return { id: contest.id, title: contest.title, status, rulesHash: hash, warnings: [...v.warnings, ...secretWarnings] };
}

/** 008 `contest draft`: a draft may only replace a draft. */
export async function draftContest(
  store: RefStore,
  input: { doc: unknown; actor: string; reason: string; now: number; secrets?: unknown },
): Promise<Registered> {
  const v = validateContest(input.doc);
  if (v.ok) {
    const existing = await getContest(store.db, v.contest.id);
    if (existing && existing.row.status !== 'draft')
      throw refused(
        `Contest ${v.contest.id} is already ${existing.row.status}; a draft can only replace a draft. Choose a new id, or amend it (contest amend).`,
      );
  }
  return registerContestDocument(store, { ...input, status: 'draft' });
}

/** 008 `contest publish` checks: the stored draft, valid. Returns it for the confirmation. */
export async function publishable(db: D1Database, id: string): Promise<{ id: string; title: string; rulesJson: string }> {
  const loaded = await db
    .prepare('SELECT id, title, status, rules_json FROM contests WHERE id = ?1')
    .bind(id)
    .first<{ id: string; title: string; status: string; rules_json: string }>();
  if (!loaded) throw codes.fail('NOT_FOUND', `No contest ${id}.`);
  if (loaded.status !== 'draft') throw refused(`Contest ${id} is ${loaded.status}; only a draft can be published.`);
  const v = validateContest(JSON.parse(loaded.rules_json));
  if (!v.ok)
    throw refused([`Contest ${id}'s rules have errors, so it can't be published:`, ...v.errors.map((i) => `  ${i.path || '/'}: ${i.message}`)].join('\n'), {
      errors: v.errors,
    });
  return { id: loaded.id, title: loaded.title, rulesJson: loaded.rules_json };
}

/** Draft → published (the stored rules, registered as published). Returns the Bingo fingerprint when one was made. */
export async function publishContest(
  store: RefStore,
  input: { id: string; actor: string; reason: string; now: number },
): Promise<Registered & { fingerprint: string | null }> {
  const loaded = await publishable(store.db, input.id);
  const r = await registerContestDocument(store, {
    doc: JSON.parse(loaded.rulesJson),
    status: 'published',
    actor: input.actor,
    reason: input.reason,
    now: input.now,
  });
  const seed = await store.db.prepare('SELECT fingerprint FROM contest_seeds WHERE contest_id = ?1').bind(input.id).first<{ fingerprint: string }>();
  return { ...r, fingerprint: seed?.fingerprint ?? null };
}
