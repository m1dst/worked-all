/**
 * `contest check | rules | draft | publish` (008 research R4; FR-007, FR-008). Runtime-neutral:
 * the database and file reads come from the context. Drafts and publishing go through refdata's
 * `contest register` (003/004), so the registry, reference-data policy and audit stay one path.
 */
import { compileContest, renderRules, rulesViewToMarkdown, validateContest, type Contest, type RulesView } from '@worked-all/rules-engine';
import { amendmentChangelog } from '../../apps/worker/src/contests/amend.js';
import { getContest } from '../../apps/worker/src/contests/store.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { currentVersionsFor, refDataFor } from '../../apps/worker/src/refdata/contest-policy.js';
import { compiledFor } from '../../apps/worker/src/scoring/contest-cache.js';
import { loadSecretRows, scopesOf } from '../../apps/worker/src/contests/secrets.js';
import { readSecretsFile, type SecretScopes } from './secrets-file.js';
import { runCommand as refdataCommand } from '../refdata/commands.js';
import { ok, parseArgs, reasonOf, refused, UsageError, type CommandResult } from './args.js';
import type { AdminContext } from './context.js';

/** Validation issues with their JSON pointers, or "valid". */
export async function contestCheck(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const files = parseArgs(argv).positional;
  if (files.length === 0) throw new UsageError('usage: contest check <file>…');
  const out: string[] = [];
  const json: { file: string; valid: boolean; issues: { severity: string; code: string; path: string; message: string }[] }[] = [];
  let failed = 0;
  for (const file of files) {
    let doc: unknown;
    try {
      doc = JSON.parse(await c.readFile(file));
    } catch (e) {
      out.push(`✗ ${file}\n    not readable as JSON: ${e instanceof Error ? e.message : String(e)}`);
      json.push({ file, valid: false, issues: [{ severity: 'error', code: 'JSON', path: '', message: 'not valid JSON' }] });
      failed++;
      continue;
    }
    const v = validateContest(doc);
    const issues = [...(v.ok ? [] : v.errors), ...v.warnings];
    out.push(v.ok && issues.length === 0 ? `✓ ${file}: valid` : `${v.ok ? '✓' : '✗'} ${file}${v.ok ? ': valid, with warnings' : ''}`);
    for (const i of issues) out.push(`    ${i.severity === 'error' ? 'error  ' : 'warning'} ${i.path || '/'}: ${i.message}`);
    // 023 (ADR-0024): a contest whose secret bonuses aren't drawn yet is valid, but can't be published.
    const notDrawn = v.ok && v.contest.secretBonuses && v.contest.secretBonuses.commitments.length === 0;
    if (notDrawn)
      out.push(
        "    notice  /secretBonuses/commitments: SECRETS_NOT_DRAWN: the secret bonuses are still to be drawn (contest bonuses draw); the contest can't be published until then",
      );
    json.push({
      file,
      valid: v.ok,
      issues: issues.map((i) => ({ severity: i.severity, code: i.code, path: i.path, message: i.message })),
      ...(notDrawn ? { notices: [{ code: 'SECRETS_NOT_DRAWN', path: '/secretBonuses/commitments' }] } : {}),
    });
    if (!v.ok) failed++;
  }
  return { code: failed ? 1 : 0, text: out.join('\n'), json };
}

/** A rules document from a file, with the reference data it would use now. */
export async function compileDocument(db: D1Database, contest: Contest, now: number) {
  const store = createD1RefStore(db);
  const v = await currentVersionsFor(store, contest, now);
  if (!v.country)
    throw new RulesUnavailable('This database has no country file yet, so the rules can’t be compiled. Import one first: npm run admin -- country check');
  return compileContest(contest, await refDataFor(store, contest.id, now, v));
}

export class RulesUnavailable extends Error {}

/** Reads and validates a rules file; a refusal names every error. */
export async function readRules(c: AdminContext, file: string): Promise<{ ok: true; contest: Contest } | { ok: false; result: CommandResult }> {
  let doc: unknown;
  try {
    doc = JSON.parse(await c.readFile(file));
  } catch (e) {
    return { ok: false, result: refused(`Couldn't read ${file} as JSON: ${e instanceof Error ? e.message : String(e)}`) };
  }
  const v = validateContest(doc);
  if (!v.ok)
    return {
      ok: false,
      result: refused([`${file} has errors (npm run admin -- contest check ${file}):`, ...v.errors.map((i) => `  ${i.path || '/'}: ${i.message}`)].join('\n'), {
        errors: v.errors,
      }),
    };
  return { ok: true, contest: v.contest };
}

/** The generated rules page: a registered contest's (with its amendments), or a file's. */
export async function contestRules(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv, ['as-revealed']);
  const [target] = a.positional;
  if (!target) throw new UsageError('usage: contest rules <file or contest id> [--secrets <file>] [--as-revealed]');
  // 023 (ADR-0024): --as-revealed shows the page as it will read once the secret bonuses are revealed:
  // with a file's secrets (--secrets), or a registered contest's stored ones.
  const asRevealed = a.has('as-revealed');
  const secretsPath = a.get('secrets');
  if (asRevealed && !secretsPath && !/^[a-z0-9-]+$/.test(target)) throw new UsageError('--as-revealed needs --secrets <file> for a rules file');
  let view: RulesView;
  try {
    const registered = /^[a-z0-9-]+$/.test(target) ? await getContest(c.db, target) : null;
    if (registered) {
      const sc = await compiledFor(createD1RefStore(c.db), c.db, target, c.now);
      if (!sc) return refused(`No contest ${target}.`);
      const revealed = asRevealed ? scopesOf(await loadSecretRows(c.db, target)) : [];
      view = renderRules(sc.cc, { changelog: await amendmentChangelog(c.db, target), revealed });
    } else {
      const r = await readRules(c, target);
      if (!r.ok) return r.result;
      let revealed: SecretScopes = [];
      if (secretsPath) {
        const s = await readSecretsFile(c, secretsPath, r.contest);
        if (!s.ok) return s.result;
        if (asRevealed) revealed = s.scopes;
      }
      view = renderRules(await compileDocument(c.db, r.contest, c.now), { revealed });
    }
  } catch (e) {
    if (e instanceof RulesUnavailable) return refused(e.message);
    throw e;
  }
  return ok(rulesViewToMarkdown(view), view);
}

function refdataContext(c: AdminContext, readFile: (p: string) => Promise<string>) {
  return { store: createD1RefStore(c.db), now: c.now, actor: c.actor, fetch: c.fetch ?? fetch, readFile };
}

/** Registers a rules file as a draft (refdata `contest register --status draft`). */
export async function contestDraft(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  const [file] = a.positional;
  if (!file) throw new UsageError('usage: contest draft <file> [--secrets <file>] --reason "…"');
  const reason = reasonOf(a);
  const r = await readRules(c, file);
  if (!r.ok) return r.result;
  const existing = await getContest(c.db, r.contest.id);
  if (existing && existing.row.status !== 'draft')
    return refused(
      `Contest ${r.contest.id} is already ${existing.row.status}; a draft can only replace a draft. Choose a new id, or amend it (contest amend).`,
    );
  // 023 (ADR-0024): a contest with secret bonuses is registered with its secrets file, which must be private.
  const secretsPath = a.get('secrets');
  if (secretsPath && c.files && !(await c.files.isPrivate(secretsPath)))
    return refused(`${secretsPath} isn't in a folder git ignores; keep secrets files in data/private/contests/ so they're never committed.`);
  return refdataCommand(refdataContext(c, c.readFile), [
    'contest',
    'register',
    file,
    '--status',
    'draft',
    ...(secretsPath ? ['--secrets', secretsPath] : []),
    '--reason',
    reason,
  ]);
}

/** Draft → published, after a confirmation naming the contest. */
export async function contestPublish(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  const [id] = a.positional;
  if (!id) throw new UsageError('usage: contest publish <contest> --reason "…"');
  const reason = reasonOf(a);
  const loaded = await c.db
    .prepare('SELECT id, title, status, rules_json FROM contests WHERE id = ?1')
    .bind(id)
    .first<{ id: string; title: string; status: string; rules_json: string }>();
  if (!loaded) return refused(`No contest ${id}.`);
  if (loaded.status !== 'draft') return refused(`Contest ${id} is ${loaded.status}; only a draft can be published.`);
  const v = validateContest(JSON.parse(loaded.rules_json));
  if (!v.ok)
    return refused([`Contest ${id}'s rules have errors, so it can't be published:`, ...v.errors.map((i) => `  ${i.path || '/'}: ${i.message}`)].join('\n'), {
      errors: v.errors,
    });
  const question = `Publish ${id} (${loaded.title}) on ${c.database}? Its rules are then fixed, and changing them needs an audited amendment.`;
  if (!a.has('yes') && !(c.confirm && (await c.confirm(question)))) return refused('Nothing was changed.');
  const stored = `stored rules of ${id}`;
  const r = await refdataCommand(
    refdataContext(c, async (p) => {
      if (p !== stored) throw new Error(`unexpected read of ${p}`);
      return loaded.rules_json;
    }),
    ['contest', 'register', stored, '--status', 'published', '--reason', reason],
  );
  // 011: a Bingo contest's seed was created with the publish; its fingerprint is public from now on.
  const seed =
    r.code === 0 ? await c.db.prepare('SELECT fingerprint FROM contest_seeds WHERE contest_id = ?1').bind(id).first<{ fingerprint: string }>() : null;
  return seed
    ? {
        ...r,
        text: `${r.text}
Bingo card fingerprint: ${seed.fingerprint} (the seed stays secret until uploads close).`,
        json: { ...(r.json as object), fingerprint: seed.fingerprint },
      }
    : r;
}
