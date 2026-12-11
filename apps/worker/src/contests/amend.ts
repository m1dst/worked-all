/**
 * Rules amendments (008 research R6; FR-012–FR-015; constitution V): a published, open or closed
 * contest's rules replaced through one audited batch, with both hashes, the rules before, a public
 * changelog entry, and every entry queued for re-scoring under the new rules. Judging contests use
 * adjustments and final ones corrections (007), so both are refused, except for a change to the
 * wording alone (`text`, `tagline`): nothing reads it to score, so it is allowed in any status but
 * draft, re-scores nobody, and moves the stored scores to the new rules hash.
 */
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { listsUsed, RefdataError, uploadsCloseAt } from '@worked-all/refdata';
import {
  bingoDefinition,
  checkSecrets,
  rulesHash,
  secretFingerprint,
  validateContest,
  type ChangeEntry,
  type Contest,
  type SecretScope,
  type SecretsFile,
} from '@worked-all/rules-engine';
import { utcText } from '../lifecycle/transitions.js';
import { bumpScoresStmt } from '../public/versions.js';
import { auditStmt } from '../refdata/audit.js';
import { registerContest } from '../refdata/contest-policy.js';
import type { RefStore } from '../refdata/d1-store.js';
import { createJobsStmts } from '../scoring/jobs.js';
import { isScopeRevealed, secretsStmts, unmatchedCommitments, type SecretRow } from './secrets.js';
import { refdataStatus, type ContestRow, type ContestStatus } from './store.js';

export const SUMMARY_MAX = 500;
const AMENDABLE: readonly string[] = ['published', 'open', 'closed'];

const toEpoch = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const deadlines = (c: Contest) => JSON.stringify([c.period.uploadsCloseAt ?? null, ...(c.period.segments ?? []).map((s) => [s.id, s.uploadsCloseAt ?? null])]);

/** True when two rules documents differ at most in their wording (`text`, `tagline`): nothing scoring, entry or dates read. */
export function wordingOnly(a: Contest, b: Contest): boolean {
  const rest = (c: Contest) => {
    const others: Partial<Contest> = { ...c };
    delete others.text;
    delete others.tagline;
    return canonicalJson(others);
  };
  return rest(a) === rest(b);
}

export interface AmendmentCheck {
  ok: boolean;
  /** Only the wording changes: allowed in judging and final, and nobody is re-scored. */
  wordingOnly?: boolean;
  /** Why it is refused (plain language), when not ok. */
  reason?: string;
  contest?: Contest;
  fromHash?: string;
  toHash?: string;
  /** 023: the secret scopes to store with the amendment (from a secrets file), with their fingerprints. */
  secrets?: (SecretScope & { fingerprint: string })[];
}

/** 023 (ADR-0024): what an amendment knows about secret bonuses: the stored scopes, and a new secrets file if given. */
export interface AmendmentSecrets {
  stored: readonly SecretRow[];
  file?: unknown;
}

/** Validates a proposed amendment against the contest's status at `now` (FR-012). */
export async function validateAmendment(
  row: ContestRow,
  doc: unknown,
  now: number,
  frozenAt: number | null,
  secrets: AmendmentSecrets = { stored: [] },
): Promise<AmendmentCheck> {
  const refuse = (reason: string): AmendmentCheck => ({ ok: false, reason });
  const late = row.status === 'judging' || row.status === 'final';
  if (!late && !AMENDABLE.includes(row.status))
    return refuse(`Contest ${row.id} is a ${row.status}; a draft is replaced with npm run admin -- contest draft <file>, not amended.`);
  const v = validateContest(doc);
  if (!v.ok) return refuse(['The amended rules have errors:', ...v.errors.map((i) => `  ${i.path || '/'}: ${i.message}`)].join('\n'));
  const next = v.contest;
  if (next.id !== row.id) return refuse(`The file is for contest ${next.id}, not ${row.id}; an amendment keeps the contest's id.`);
  const fromHash = row.rules_hash;
  const toHash = await rulesHash(next);
  if (fromHash === toHash) return refuse('The rules are identical; there is nothing to amend.');
  const prior = JSON.parse(row.rules_json) as Contest;
  // The wording alone (text, tagline): every other check below compares parts that are unchanged.
  if (wordingOnly(prior, next)) return { ok: true, wordingOnly: true, contest: next, fromHash, toHash };
  const only = 'Only the wording (text, tagline) can still change.';
  if (row.status === 'judging')
    return refuse(`Contest ${row.id} is in judging; its rules can't be amended. ${only} Judges use adjustments (npm run admin -- results adjust).`);
  if (row.status === 'final')
    return refuse(
      `Contest ${row.id} is final; its rules can't be amended. ${only} Published results change only by a correction (npm run admin -- results correct).`,
    );
  const start = toEpoch(next.period.start);
  const end = toEpoch(next.period.end);
  if (row.starts_at <= now && start > now)
    return refuse(`Contest ${row.id} is ${row.status} and started on ${utcText(row.starts_at)}; its start can't move into the future (${utcText(start)}).`);
  if (row.ends_at <= now && end > now)
    return refuse(`Contest ${row.id} is ${row.status} and ended on ${utcText(row.ends_at)}; its end can't move into the future (${utcText(end)}).`);
  if (row.status === 'open' && end <= start) return refuse(`The amended end (${utcText(end)}) is not after the start (${utcText(start)}).`);
  // 011 (ADR-0018): a published Bingo contest's cards come from its card definition and entity, frozen with the seed.
  if (!!prior.bingo !== !!next.bingo)
    return refuse(
      `Contest ${row.id} was published ${prior.bingo ? 'with' : 'without'} Bingo cards; adding or removing them would change every card, so it can't be amended that way.`,
    );
  if (prior.bingo && next.bingo && bingoDefinition(prior).definitionKey !== bingoDefinition(next).definitionKey)
    return refuse(
      `Changing contest ${row.id}'s Bingo card (its size, free square, lines, points or what is collected) would change every card, so it can't be amended.`,
    );
  if (frozenAt !== null) {
    const before = prior;
    if (deadlines(before) !== deadlines(next))
      return refuse(`Contest ${row.id}'s reference data froze when uploads closed (${utcText(frozenAt)}); its uploads-close time can't change any more.`);
    if (JSON.stringify(listsUsed(before)) !== JSON.stringify(listsUsed(next)))
      return refuse(`Contest ${row.id}'s reference data froze when uploads closed (${utcText(frozenAt)}); it can't start using other lists.`);
  }
  // 023 (ADR-0024): a revealed scope's rules are fixed; others change only with a matching secrets file.
  const before = new Map((prior.secretBonuses?.commitments ?? []).map((c) => [c.scope, c.fingerprint]));
  const after = new Map((next.secretBonuses?.commitments ?? []).map((c) => [c.scope, c.fingerprint]));
  for (const scope of new Set([...before.keys(), ...after.keys()]))
    if (before.get(scope) !== after.get(scope) && (isScopeRevealed(prior, scope, now) || isScopeRevealed(next, scope, now)))
      return refuse(`SECRET_ALREADY_REVEALED: contest ${row.id}'s secret bonuses for "${scope}" have been revealed, so they can't change any more.`);
  if (next.secretBonuses && !next.secretBonuses.commitments.length)
    return refuse(`SECRETS_MISSING: contest ${row.id} is ${row.status}, so its secret bonuses must stay drawn.`);
  let stored: AmendmentCheck['secrets'];
  if (secrets.file !== undefined) {
    if (!next.secretBonuses) return refuse(`Contest ${row.id}'s amended rules have no "secretBonuses", so they take no secrets file.`);
    const errors = (await checkSecrets(next, secrets.file)).filter((x) => x.severity === 'error');
    if (errors.length)
      return refuse(
        ["The secrets file doesn't match the amended rules:", ...errors.map((x) => `  ${x.code}${x.scope ? ` (${x.scope})` : ''}: ${x.message}`)].join('\n'),
      );
    const f = secrets.file as SecretsFile;
    stored = await Promise.all(f.scopes.map(async (x) => ({ ...x, fingerprint: await secretFingerprint(f.contest, x) })));
  } else if (next.secretBonuses) {
    const missing = unmatchedCommitments(next, secrets.stored);
    if (missing.length)
      return refuse(`SECRETS_MISSING: the amended rules commit to new secret bonuses for ${missing.join(', ')}; give the matching file with --secrets <file>.`);
  }
  return { ok: true, contest: next, fromHash, toHash, ...(stored ? { secrets: stored } : {}) };
}

// ── The readable diff ────────────────────────────────────────────────────────────────────────

const dateText = (iso: string | undefined) => (iso ? utcText(toEpoch(iso)) : 'none');
const listOf = (v: unknown): string[] | 'all' => (v === 'all' || v === undefined ? 'all' : (v as string[]));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function setDiff(label: string, a: unknown, b: unknown, out: string[]) {
  const x = listOf(a);
  const y = listOf(b);
  if (same(x, y)) return;
  if (x === 'all' || y === 'all') {
    out.push(`${label}: ${x === 'all' ? 'all' : x.join(', ')} → ${y === 'all' ? 'all' : y.join(', ')}`);
    return;
  }
  const added = y.filter((v) => !x.includes(v));
  const removed = x.filter((v) => !y.includes(v));
  out.push(
    `${label}: ${[added.length ? `added ${added.join(', ')}` : '', removed.length ? `removed ${removed.join(', ')}` : ''].filter(Boolean).join('; ') || 'reordered'}`,
  );
}

function byIdDiff<T extends { id: string; title?: string }>(label: string, a: readonly T[] | undefined, b: readonly T[] | undefined, out: string[]) {
  const x = new Map((a ?? []).map((i) => [i.id, i]));
  const y = new Map((b ?? []).map((i) => [i.id, i]));
  for (const [id, i] of y) if (!x.has(id)) out.push(`${label}: added ${i.title ?? id}`);
  for (const [id, i] of x) if (!y.has(id)) out.push(`${label}: removed ${i.title ?? id}`);
  for (const [id, i] of y) if (x.has(id) && !same(x.get(id), i)) out.push(`${label}: ${i.title ?? id} changed`);
}

/** The changes between two rules documents as plain lines (dates, contacts, entity and scoring, boards, awards, entry). */
export function diffRules(a: Contest, b: Contest): string[] {
  const out: string[] = [];
  if (a.title !== b.title) out.push(`Title: "${a.title}" → "${b.title}"`);
  for (const [k, label] of [
    ['start', 'Start'],
    ['end', 'End'],
    ['uploadsCloseAt', 'Uploads close'],
  ] as const)
    if (a.period[k] !== b.period[k]) out.push(`${label}: ${dateText(a.period[k])} → ${dateText(b.period[k])}`);
  byIdDiff('Periods', a.period.segments, b.period.segments, out);

  setDiff('Bands', a.contacts.bands, b.contacts.bands, out);
  setDiff('Modes', a.contacts.modes, b.contacts.modes, out);
  const otherContacts = new Set([...Object.keys(a.contacts), ...Object.keys(b.contacts)].filter((k) => k !== 'bands' && k !== 'modes'));
  for (const k of [...otherContacts].sort())
    if (!same((a.contacts as unknown as Record<string, unknown>)[k], (b.contacts as unknown as Record<string, unknown>)[k])) out.push(`Contacts: ${k} changed`);

  if (!same(a.entity, b.entity))
    out.push(`What counts: ${a.entity.label} → ${b.entity.label}${a.entity.label === b.entity.label ? ' (definition changed)' : ''}`);
  if (!same(a.countOncePer, b.countOncePer)) out.push(`Counted once per: ${a.countOncePer.join(', ')} → ${b.countOncePer.join(', ')}`);
  if (!same(a.points, b.points)) out.push('Scoring: points changed');
  if (!same(a.aggregate, b.aggregate)) out.push('Scoring: how scores add up changed');
  if (!same(a.ranking, b.ranking)) out.push('Ranking and tie-breaks changed');
  byIdDiff('Boards', a.leaderboards, b.leaderboards, out);
  byIdDiff('Awards', a.awards, b.awards, out);
  if (!same(a.awardPolicy, b.awardPolicy)) out.push('Award policy changed');
  if (!same(a.entry, b.entry)) out.push('Entry rules changed');
  if (!same(a.referenceData, b.referenceData)) out.push('Reference data policy changed');
  if (!same(a.text, b.text) || a.tagline !== b.tagline) out.push('Rules text changed');
  secretBonusDiff(a, b, out);
  const covered = new Set([
    '$schema',
    'schema',
    'id',
    'title',
    'tagline',
    'period',
    'contacts',
    'entity',
    'countOncePer',
    'points',
    'aggregate',
    'ranking',
    'leaderboards',
    'awards',
    'awardPolicy',
    'entry',
    'referenceData',
    'text',
    'secretBonuses',
  ]);
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort())
    if (!covered.has(k) && !same((a as unknown as Record<string, unknown>)[k], (b as unknown as Record<string, unknown>)[k])) out.push(`${k} changed`);
  return out;
}

/** 023 (ADR-0024): secret bonus changes, naming each period and its old and new fingerprints, never a rule. */
function secretBonusDiff(a: Contest, b: Contest, out: string[]) {
  const x = a.secretBonuses;
  const y = b.secretBonuses;
  if (!x && !y) return;
  if (!x || !y) {
    out.push(`Secret bonuses ${y ? 'added' : 'removed'}`);
    return;
  }
  const times = (m: number[]) => m.map((t) => `×${t}`).join(', ');
  if (!same(x.multipliers, y.multipliers)) out.push(`Secret bonuses: ${times(x.multipliers)} → ${times(y.multipliers)}`);
  if ((x.stack ?? false) !== (y.stack ?? false)) out.push(`Secret bonuses: ${y.stack ? 'they now combine' : 'only the largest now applies'}`);
  const title = (scope: string) => (scope === '*' ? 'the whole contest' : (b.period.segments?.find((s) => s.id === scope)?.title ?? scope));
  const short = (fp: string) => `${fp.slice(0, 8)}…`;
  const before = new Map(x.commitments.map((c) => [c.scope, c.fingerprint]));
  const after = new Map(y.commitments.map((c) => [c.scope, c.fingerprint]));
  for (const [scope, fp] of after) {
    const old = before.get(scope);
    if (old === undefined) out.push(`Secret bonuses for ${title(scope)} added (fingerprint ${short(fp)})`);
    else if (old !== fp) out.push(`Secret bonuses for ${title(scope)} changed (fingerprint ${short(old)} → ${short(fp)})`);
  }
  for (const scope of before.keys()) if (!after.has(scope)) out.push(`Secret bonuses for ${title(scope)} removed`);
}

/** The public summary: whole lines joined until the next won't fit, then "and N more changes" (≤ 500 characters). */
export function summaryOf(lines: readonly string[], max = SUMMARY_MAX): string {
  if (lines.length === 0) return 'Rules updated';
  const all = lines.join('; ');
  if (all.length <= max) return all;
  for (let k = lines.length - 1; k >= 0; k--) {
    const rest = lines.length - k;
    const text = [...lines.slice(0, k), `and ${rest} more change${rest === 1 ? '' : 's'}`].join('; ');
    if (text.length <= max) return text;
  }
  return `${lines.length} changes`;
}

// ── Applying ────────────────────────────────────────────────────────────────────────────────

export interface AmendmentInput {
  row: ContestRow;
  contest: Contest;
  fromHash: string;
  toHash: string;
  lines: readonly string[];
  reason: string;
  actor: string;
  now: number;
  /** 023: secret scopes to store, after the contest row (the 0011 triggers check their fingerprints). */
  secrets?: (SecretScope & { fingerprint: string })[];
}

/** Every entry of the contest, whatever its status: withdrawn entrants keep their credits (005), so they are re-scored too. */
export async function entryPlayerIds(db: D1Database, contestId: string): Promise<number[]> {
  return (await db.prepare('SELECT player_id FROM entries WHERE contest_id = ?1 ORDER BY player_id').bind(contestId).all<{ player_id: number }>()).results.map(
    (r) => r.player_id,
  );
}

/** The one batch (research R6 step 2). */
export function amendmentStmts(db: D1Database, store: RefStore, a: AmendmentInput, playerIds: readonly number[]): D1PreparedStatement[] {
  const summary = summaryOf(a.lines);
  const c = a.contest;
  const wording = wordingOnly(JSON.parse(a.row.rules_json) as Contest, c);
  return [
    db
      .prepare(
        'UPDATE contests SET title = ?2, rules_json = ?3, rules_hash = ?4, starts_at = ?5, ends_at = ?6, uploads_close_at = ?7, updated_at = ?8 WHERE id = ?1 AND rules_hash = ?9',
      )
      .bind(c.id, c.title, JSON.stringify(c), a.toHash, toEpoch(c.period.start), toEpoch(c.period.end), uploadsCloseAt(c), a.now, a.fromHash),
    ...(a.secrets ? secretsStmts(db, c.id, a.secrets, a.now) : []),
    db
      .prepare(
        `INSERT INTO contest_amendments (contest_id, from_hash, to_hash, from_rules_json, summary, reason, amended_by, amended_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE EXISTS (SELECT 1 FROM contests WHERE id = ?1 AND rules_hash = ?3 AND updated_at = ?8)`,
      )
      .bind(c.id, a.fromHash, a.toHash, a.row.rules_json, summary, a.reason, a.actor, a.now),
    db
      .prepare(
        `INSERT INTO changelog_entries (contest_id, at, kind, text, detail_json)
         SELECT ?1, ?2, 'amendment', ?3, json_object('fromHash', ?4, 'toHash', ?5, 'amendment', id) FROM contest_amendments
          WHERE contest_id = ?1 AND to_hash = ?5 AND amended_at = ?2 ORDER BY id DESC LIMIT 1`,
      )
      .bind(c.id, a.now, `Rules amended: ${summary}`, a.fromHash, a.toHash),
    auditStmt(store, {
      at: a.now,
      actor: a.actor,
      action: 'contest.amend',
      target: c.id,
      reason: a.reason,
      detail: { fromHash: a.fromHash, toHash: a.toHash, changes: a.lines, ...(wording ? { wordingOnly: true } : {}) },
    }),
    ...(wording
      ? // The scores don't change, so they move to the new hash rather than look stale (staleScores).
        [db.prepare('UPDATE scores SET rules_hash = ?3 WHERE contest_id = ?1 AND rules_hash = ?2').bind(c.id, a.fromHash, a.toHash)]
      : [
          bumpScoresStmt(db, c.id, a.now),
          ...createJobsStmts(db, { contestId: c.id, playerIds: [...playerIds], cause: 'organiser', requestId: null, now: a.now }),
        ]),
  ];
}

export class AmendError extends Error {}

/**
 * Applies a validated amendment: refreshes the reference-data policy (003 `registerContest`,
 * unless frozen), then the one batch. Returns the amendment's id and the entries queued. A
 * wording-only amendment leaves the policy alone and queues nobody.
 */
export async function applyAmendment(db: D1Database, store: RefStore, a: AmendmentInput): Promise<{ id: number; summary: string; queued: number }> {
  const wording = wordingOnly(JSON.parse(a.row.rules_json) as Contest, a.contest);
  const policy = wording ? null : await store.getPolicy(a.row.id);
  if (!wording && policy?.frozenAt == null) {
    try {
      await registerContest(store, { contest: a.contest, status: refdataStatus(a.row.status as ContestStatus), now: a.now });
    } catch (e) {
      if (e instanceof RefdataError) throw new AmendError(e.message);
      throw e;
    }
  }
  const ids = wording ? [] : await entryPlayerIds(db, a.row.id);
  const results = await db.batch(amendmentStmts(db, store, a, ids));
  if ((results[0]!.meta.changes ?? 0) !== 1)
    throw new AmendError(`Contest ${a.row.id}'s rules changed while this amendment was being prepared; nothing was changed. Run it again.`);
  const row = await db
    .prepare('SELECT id, summary FROM contest_amendments WHERE contest_id = ?1 AND to_hash = ?2 ORDER BY id DESC LIMIT 1')
    .bind(a.row.id, a.toHash)
    .first<{ id: number; summary: string }>();
  return { id: row!.id, summary: row!.summary, queued: ids.length };
}

/** A contest's amendments as the engine's changelog entries for the rules page (oldest first). */
export async function amendmentChangelog(db: D1Database, contestId: string): Promise<ChangeEntry[]> {
  const rows = (
    await db
      .prepare('SELECT amended_at, summary, from_hash, to_hash FROM contest_amendments WHERE contest_id = ?1 ORDER BY amended_at, id')
      .bind(contestId)
      .all<{ amended_at: number; summary: string; from_hash: string; to_hash: string }>()
  ).results;
  return rows.map((r) => ({ at: r.amended_at, kind: 'amendment', summary: r.summary, fromHash: r.from_hash, toHash: r.to_hash }));
}
