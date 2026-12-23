/**
 * The organiser's scoring commands (005 contracts/cli.md). Runtime-neutral: they run over a D1
 * binding (radio-kit's `openD1` in the CLI, Miniflare D1 in the tests) and use the Worker's own
 * scoring code, so a local rebuild is the same computation the site does.
 */
import { explainQso, enrichQso } from '@worked-all/rules-engine';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { entrantContextFor } from '../../apps/worker/src/entries/service.js';
import { CONTACT_COLUMNS, engineQsoOf, type ContactRow } from '../../apps/worker/src/scoring/contacts.js';
import { compiledFor } from '../../apps/worker/src/scoring/contest-cache.js';
import { applyRebuild, compareResults, rebuildContest, staleScores, storedContest } from '../../apps/worker/src/scoring/rebuild.js';
import { scoringStep } from '../../apps/worker/src/scoring/scheduled.js';
import { snapshotStep } from '../../apps/worker/src/public/snapshot.js';
import { table, UsageError } from '../entrants/commands.js';

export { UsageError };

export interface CommandContext {
  db: D1Database;
  now: number;
  actor: string;
}

export interface CommandResult {
  code: 0 | 1 | 2;
  text: string;
  json: unknown;
}

const ok = (text: string, json: unknown): CommandResult => ({ code: 0, text, json });
const fmt = (t: number | null | undefined) => (t === null || t === undefined ? '' : new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC');
interface Args {
  positional: string[];
  flags: Map<string, string[]>;
}
const BOOLEAN_FLAGS = new Set(['json', 'yes', 'apply', 'all']);

export function parseArgs(argv: readonly string[]): Args {
  const positional: string[] = [];
  const flags = new Map<string, string[]>();
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i]!;
    if (!x.startsWith('--')) {
      positional.push(x);
      continue;
    }
    const name = x.slice(2);
    const value = BOOLEAN_FLAGS.has(name) ? 'true' : argv[++i];
    if (value === undefined) throw new UsageError(`--${name} needs a value`);
    flags.set(name, [...(flags.get(name) ?? []), value]);
  }
  if (positional[0] === 'scoring') positional.shift();
  return { positional, flags };
}
const flag = (a: Args, name: string) => a.flags.get(name)?.at(-1);

const USAGE = `usage: scoring <rebuild <contest>|--all [--apply --reason "…"] | requests | jobs [--contest <id>] [--status <s>] | step [--max <n>] | explain <contest> <CALL> <fingerprint> | snapshot [--contest <id>]>`;

async function rebuild(c: CommandContext, a: Args): Promise<CommandResult> {
  const apply = a.flags.has('apply');
  const reason = (flag(a, 'reason') ?? '').trim();
  if (apply && !reason) throw new UsageError('rebuild --apply needs --reason "<why>" (it is recorded in the audit trail).');
  const store = createD1RefStore(c.db);
  const ids = a.flags.has('all')
    ? (await c.db.prepare("SELECT id FROM contests WHERE status IN ('open', 'closed', 'judging', 'final') ORDER BY id").all<{ id: string }>()).results.map(
        (r) => r.id,
      )
    : a.positional[1]
      ? [a.positional[1]]
      : [];
  if (!ids.length) throw new UsageError('usage: scoring rebuild <contest> | --all [--apply --reason "…"]');
  const lines: string[] = [];
  const out: unknown[] = [];
  let differ = false;
  for (const id of ids) {
    const rebuilt = await rebuildContest(c.db, store, id, c.now);
    const diffs = compareResults(await storedContest(c.db, id), rebuilt);
    const stale = await staleScores(c.db, id, rebuilt.sc.engineVersion, rebuilt.sc.rulesHash);
    if (stale.length) lines.push(`${id}: ${stale.length} stored score(s) were computed by another engine version or rules hash.`);
    if (!diffs.length) {
      lines.push(`${id}: identical (${rebuilt.entrants.length} entrants).`);
      out.push({ contest: id, identical: true, stale });
      continue;
    }
    if (apply && rebuilt.sc.row.status === 'final') {
      // 007 (FR-016): a final contest's published results never change; corrections are new revisions.
      lines.push(`${id}: final, so nothing was written (${diffs.length} difference(s)). To change published results, use npm run results -- correct.`);
      out.push({ contest: id, identical: false, applied: false, final: true, differences: diffs.length });
      continue;
    }
    if (apply) {
      const statements = await applyRebuild(c.db, rebuilt, c.now);
      await c.db
        .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
        .bind(c.now, `organiser:${c.actor}`, 'scoring.rebuild', id, reason, JSON.stringify({ differences: diffs.length, statements }))
        .run();
      lines.push(`${id}: ${diffs.length} difference(s) written.`);
      out.push({ contest: id, identical: false, applied: true, differences: diffs.length });
      continue;
    }
    differ = true;
    lines.push(`${id}: ${diffs.length} difference(s):`);
    lines.push(
      table(
        ['Entrant', 'What', 'Board', 'Key', 'Stored', 'Rebuilt'],
        diffs.slice(0, 50).map((d) => [d.callsign, d.what, d.board, d.key ?? '', short(d.stored), short(d.rebuilt)]),
      ),
    );
    if (diffs.length > 50) lines.push(`… and ${diffs.length - 50} more (use --json).`);
    out.push({ contest: id, identical: false, differences: diffs, stale });
  }
  return { code: differ ? 1 : 0, text: lines.join('\n'), json: out };
}

const short = (v: unknown) => {
  if (v === null || v === undefined) return '(none)';
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  const total = /"total":(-?[\d.]+)/.exec(s);
  return total ? `total ${total[1]}` : s.length > 40 ? `${s.slice(0, 37)}…` : s;
};

async function requests(c: CommandContext): Promise<CommandResult> {
  const rows = (
    await c.db
      .prepare(
        `SELECT r.id, r.contest_id, r.kind, r.created_at, s.cursor, COALESCE(s.jobs_created, 0) AS jobs,
                (SELECT COUNT(*) FROM scoring_jobs j WHERE j.request_id = r.id AND j.status IN ('pending', 'running')) AS active
           FROM rescore_requests r LEFT JOIN rescore_scans s ON s.request_id = r.id WHERE r.done_at IS NULL ORDER BY r.id`,
      )
      .all<{ id: number; contest_id: string; kind: string; created_at: number; cursor: string | null; jobs: number; active: number }>()
  ).results;
  if (!rows.length) return ok('No pending re-score requests.', []);
  const steps = rows.reduce((n, r) => n + (r.cursor === 'done' ? 0 : 1) + r.active, 0);
  return ok(
    `${table(
      ['Id', 'Contest', 'Kind', 'Created', 'Scan', 'Jobs', 'Active'],
      rows.map((r) => [r.id, r.contest_id, r.kind, fmt(r.created_at), r.cursor === 'done' ? 'done' : (r.cursor ?? 'not started'), r.jobs, r.active]),
    )}\nAbout ${steps} step(s) left (more for large entrants).`,
    rows,
  );
}

async function jobs(c: CommandContext, a: Args): Promise<CommandResult> {
  const contest = flag(a, 'contest') ?? null;
  const status = flag(a, 'status') ?? null;
  const rows = (
    await c.db
      .prepare(
        `SELECT j.id, j.contest_id, p.callsign, j.cause, j.status, j.contacts_done, j.old_total, j.new_total, j.updated_at FROM scoring_jobs j JOIN players p ON p.id = j.player_id
          WHERE (?1 IS NULL OR j.contest_id = ?1) AND (?2 IS NULL OR j.status = ?2) ORDER BY j.id DESC LIMIT 200`,
      )
      .bind(contest, status)
      .all<{
        id: number;
        contest_id: string;
        callsign: string;
        cause: string;
        status: string;
        contacts_done: number;
        old_total: number | null;
        new_total: number | null;
        updated_at: number;
      }>()
  ).results;
  if (!rows.length) return ok('No scoring jobs.', []);
  return ok(
    table(
      ['Id', 'Contest', 'Entrant', 'Cause', 'Status', 'Contacts', 'Before', 'After', 'Updated'],
      rows.map((r) => [r.id, r.contest_id, r.callsign, r.cause, r.status, r.contacts_done, r.old_total, r.new_total, fmt(r.updated_at)]),
    ),
    rows,
  );
}

async function step(c: CommandContext, a: Args): Promise<CommandResult> {
  const max = Number(flag(a, 'max') ?? 100);
  if (!Number.isInteger(max) || max < 1) throw new UsageError('--max must be a positive whole number');
  const outcomes: string[] = [];
  for (let i = 0; i < max; i++) {
    const r = await scoringStep(c.db, c.now, { maxContacts: 5000, by: 'cron' });
    outcomes.push(r.outcome);
    // 039: nothing to take, or only jobs another stepper holds (the runner, a page): stop here.
    if (!r.again || r.outcome === 'idle' || r.outcome === 'held') break;
  }
  const idle = outcomes.at(-1) !== undefined && !(await import('../../apps/worker/src/scoring/scheduled.js').then((m) => m.scoringDue(c.db)));
  return ok(`Ran ${outcomes.length} step(s); ${idle ? 'nothing left to do.' : 'more remain.'}`, { steps: outcomes.length, idle, outcomes });
}

async function explain(c: CommandContext, a: Args): Promise<CommandResult> {
  const [, contestId, call, fingerprint] = a.positional;
  if (!contestId || !call || !fingerprint) throw new UsageError('usage: scoring explain <contest> <CALL> <fingerprint>');
  const p = await c.db.prepare('SELECT id FROM players WHERE callsign = ?1').bind(call.toUpperCase()).first<{ id: number }>();
  if (!p) return { code: 1, text: `No entrant ${call.toUpperCase()}.`, json: { error: 'not found' } };
  const row = await c.db
    .prepare(`SELECT ${CONTACT_COLUMNS} FROM contacts WHERE player_id = ?1 AND fingerprint = ?2`)
    .bind(p.id, fingerprint)
    .first<ContactRow>();
  if (!row) return { code: 1, text: 'No such contact for that entrant.', json: { error: 'not found' } };
  const sc = await compiledFor(createD1RefStore(c.db), c.db, contestId, c.now);
  const entrant = await entrantContextFor(c.db, contestId, p.id, c.now);
  if (!sc || !entrant) return { code: 1, text: 'That entrant has no entry in that contest.', json: { error: 'no entry' } };
  const ex = explainQso(sc.cc, enrichQso(sc.cc, engineQsoOf(row, contestId)), entrant);
  return ok(ex.map((e) => `${e.board}: ${e.outcome} (${e.code}) ${e.message}`).join('\n'), ex);
}

async function snapshot(c: CommandContext, a: Args): Promise<CommandResult> {
  const only = flag(a, 'contest');
  let cursor: string | null = null;
  const done: string[] = [];
  for (let i = 0; i < 100; i++) {
    const r = await snapshotStep(c.db, c.now, cursor, only);
    if (r.outcome === 'snapshot') done.push(`${r.counts.rows} rows`);
    if (!r.again) break;
    cursor = r.cursor ?? null;
  }
  return ok(done.length ? `Weekly snapshot taken for ${done.length} contest(s) (${done.join(', ')}).` : 'No contest needed a snapshot.', {
    contests: done.length,
  });
}

export async function runCommand(c: CommandContext, argv: readonly string[]): Promise<CommandResult> {
  try {
    const a = parseArgs(argv);
    switch (a.positional[0]) {
      case 'rebuild':
        return await rebuild(c, a);
      case 'requests':
        return await requests(c);
      case 'jobs':
        return await jobs(c, a);
      case 'step':
        return await step(c, a);
      case 'explain':
        return await explain(c, a);
      case 'snapshot':
        return await snapshot(c, a);
      default:
        throw new UsageError(USAGE);
    }
  } catch (e) {
    if (e instanceof UsageError) return { code: 2, text: e.message, json: { error: e.message } };
    throw e;
  }
}
