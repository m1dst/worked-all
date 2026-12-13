/**
 * The organiser's results commands (007 contracts/cli.md): the contest lifecycle, judges'
 * adjustments, the award preview, finalising and corrections. Runtime-neutral (a D1 binding from
 * the CLI or the tests). Heavy work (finalising, corrections) runs here, in local Node, never in a
 * Worker request (constitution I).
 */
import type { Contest } from '@worked-all/rules-engine';
import { advance, dueTransitions, nextTransition, utcText } from '../../apps/worker/src/lifecycle/transitions.js';
import { effectText, listAdjustments, makeAdjustment, runEntrantJobs, undoAdjustment, type AdjustKind } from '../../apps/worker/src/results/adjust.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { awardsPreview, previewText } from '../../apps/worker/src/results/awards-preview.js';
import { planCorrection, publishCorrection } from '../../apps/worker/src/results/correct.js';
import { currentRevision, finalise, finaliseBlockers, type RevisionPlan } from '../../apps/worker/src/results/finalise.js';
import { FUN_KIND_IDS, isFunKind } from '@worked-all/rules-engine';
import { funPreview, funSettings, setFunAwards, type FunPreview } from '../../apps/worker/src/results/fun.js';
import { table, UsageError } from '../entrants/commands.js';

export { UsageError };

export interface CommandContext {
  db: D1Database;
  now: number;
  actor: string;
  /** Asks the organiser to confirm (the CLI prompts; tests answer). Not called with `--yes`. */
  confirm?: (question: string) => Promise<boolean>;
  /** Asks for typed text (finalise and correct: the contest id). Not called with `--yes`. */
  ask?: (question: string) => Promise<string>;
}

export interface CommandResult {
  code: 0 | 1 | 2;
  text: string;
  json: unknown;
}

export const ok = (text: string, json: unknown): CommandResult => ({ code: 0, text, json });
export const refused = (text: string, json: unknown = { error: text }): CommandResult => ({ code: 1, text, json });

export const USAGE = [
  'usage: results <command> <contest> [options]',
  '  status <contest>                        status, next step, adjustments, whether it can be finalised',
  '  advance <contest> --reason "…"          make overdue time-based steps now',
  '  adjust <contest> disallow <CALL> <fingerprint> --public "…" [--note "…"] --reason "…"',
  '  adjust <contest> points <CALL> <board> <±N> --public "…" [--note "…"] --reason "…"',
  '  adjust <contest> disqualify <CALL> [<board>] --public "…" [--note "…"] --reason "…"',
  '  adjustments <contest> [--all]           adjustments with their public reasons and private notes',
  '  undo <contest> <adjustment-id> --reason "…"',
  '  awards <contest>                        the award preview, with every decision',
  '  finalise <contest> --reason "…"         publish the results (revision 1); the contest becomes final',
  '  correct <contest> --note "…" --reason "…"   publish pending corrections as a new revision',
  '  fun <contest>                           the fun awards preview (026); writes nothing',
  '  fun <contest> on [--leave-out k1,k2] --reason "…" | off --reason "…"   switch fun awards on or off',
  '  detail <contest>|--all [--apply --reason "…"]   fill period tables\' detail for contests scored before it (034); a dry run without --apply',
].join('\n');

/** Commands that write (the CLI asks before writing to the live database). */
export const WRITES = new Set(['advance', 'adjust', 'undo', 'finalise', 'correct']);

/** Whether this command line writes: `fun` only with `on` or `off` (026 contracts/cli.md). */
export function isWrite(a: Args): boolean {
  const cmd = a.positional[0] ?? '';
  if (cmd === 'fun') return a.positional[2] === 'on' || a.positional[2] === 'off';
  if (cmd === 'detail') return a.flags.get('apply') === 'true';
  return WRITES.has(cmd);
}

export interface Args {
  positional: string[];
  flags: Map<string, string>;
  yes: boolean;
  json: boolean;
}

export function parseArgs(argv: readonly string[]): Args {
  const positional: string[] = [];
  const flags = new Map<string, string>();
  let yes = false;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i]!;
    if (x === '--json') json = true;
    else if (x === '--yes') yes = true;
    else if (x === '--all' || x === '--force-public' || x === '--apply') flags.set(x.slice(2), 'true');
    else if (x.startsWith('--')) {
      const v = argv[++i];
      if (v === undefined) throw new UsageError(`${x} needs a value`);
      flags.set(x.slice(2), v);
    } else positional.push(x);
  }
  if (positional[0] === 'results') positional.shift();
  return { positional, flags, yes, json };
}

export function reasonOf(a: Args): string {
  const r = (a.flags.get('reason') ?? '').trim();
  if (!r) throw new UsageError('This command needs --reason "<why>" (it is recorded in the audit trail).');
  if (r.length > 300) throw new UsageError('A reason can be at most 300 characters.');
  return r;
}

interface ContestRow {
  id: string;
  title: string;
  status: string;
  rules_json: string;
  starts_at: number;
  ends_at: number;
  uploads_close_at: number;
}

export async function contestOf(c: CommandContext, id: string | undefined): Promise<ContestRow> {
  if (!id) throw new UsageError(USAGE);
  const row = await c.db
    .prepare('SELECT id, title, status, rules_json, starts_at, ends_at, uploads_close_at FROM contests WHERE id = ?1')
    .bind(id)
    .first<ContestRow>();
  if (!row) throw new NotFound(`No contest ${id}.`);
  return row;
}

class NotFound extends Error {}

export interface StatusJson {
  id: string;
  status: string;
  next: { to: string; dueAt: string; overdue: boolean } | null;
  adjustments: { active: number; undone: number; pendingCorrection: number };
  pendingJobs: number;
  canFinalise: boolean;
  reasons: string[];
  revision: number | null;
}

export async function statusOf(c: CommandContext, row: ContestRow): Promise<StatusJson> {
  const [adj, jobs, rev] = await c.db.batch([
    c.db
      .prepare(
        `SELECT SUM(undone_at IS NULL AND (phase = 'judging' OR published_in IS NOT NULL)) AS active, SUM(undone_at IS NOT NULL) AS undone,
                SUM(undone_at IS NULL AND phase = 'correction' AND published_in IS NULL) AS pending FROM adjustments WHERE contest_id = ?1`,
      )
      .bind(row.id),
    c.db.prepare("SELECT COUNT(*) AS n FROM scoring_jobs WHERE contest_id = ?1 AND status IN ('pending', 'running')").bind(row.id),
    c.db.prepare('SELECT MAX(revision) AS r FROM result_revisions WHERE contest_id = ?1').bind(row.id),
  ]);
  const a = adj!.results[0] as { active: number | null; undone: number | null; pending: number | null };
  const pendingJobs = (jobs!.results[0] as { n: number }).n;
  const revision = (rev!.results[0] as { r: number | null }).r;
  const next = nextTransition(row);
  const reasons: string[] = [];
  if (row.status !== 'judging') reasons.push(`the contest is ${row.status}; only a contest in judging can be finalised`);
  if (pendingJobs > 0) reasons.push(`${pendingJobs} re-scoring job(s) are still running (npm run scoring -- step)`);
  return {
    id: row.id,
    status: row.status,
    next: next ? { to: next.to, dueAt: new Date(next.dueAt * 1000).toISOString(), overdue: next.dueAt <= c.now } : null,
    adjustments: { active: a.active ?? 0, undone: a.undone ?? 0, pendingCorrection: a.pending ?? 0 },
    pendingJobs,
    canFinalise: reasons.length === 0,
    reasons,
    revision,
  };
}

async function status(c: CommandContext, a: Args): Promise<CommandResult> {
  const row = await contestOf(c, a.positional[1]);
  const s = await statusOf(c, row);
  const nextText = s.next
    ? `${s.next.to} on ${utcText(Date.parse(s.next.dueAt) / 1000)}${s.next.overdue ? ' (overdue: npm run results -- advance)' : ''}`
    : 'none (finalising is the organiser’s step)';
  const text = [
    `${row.title} (${row.id})`,
    table(
      ['', ''],
      [
        ['Status', s.status],
        [
          'Next',
          s.status === 'judging' || s.status === 'final' || s.status === 'draft' ? (s.status === 'judging' ? 'final, when you finalise' : '—') : nextText,
        ],
        ['Adjustments', `${s.adjustments.active} in force, ${s.adjustments.undone} undone, ${s.adjustments.pendingCorrection} pending correction`],
        ['Re-scoring jobs', String(s.pendingJobs)],
        ['Results', s.revision === null ? 'not published' : `revision ${s.revision}`],
        ['Can finalise', s.canFinalise ? 'yes' : `no: ${s.reasons.join('; ')}`],
      ],
    ),
  ].join('\n');
  return ok(text, s);
}

async function advanceCmd(c: CommandContext, a: Args): Promise<CommandResult> {
  const reason = reasonOf(a);
  const row = await contestOf(c, a.positional[1]);
  const steps = dueTransitions(row, c.now);
  if (!steps.length) {
    const next = nextTransition(row);
    return refused(next ? `Nothing is due: ${row.id} becomes ${next.to} on ${utcText(next.dueAt)}.` : `Nothing is due: ${row.id} is ${row.status}.`);
  }
  await advance(c.db, row, steps, `organiser:${c.actor}`, reason, c.now);
  return ok(`${row.id}: ${steps.map((s) => `${s.from} → ${s.to}`).join(', ')}.`, { id: row.id, steps });
}

/** 024: shared with the site's organiser page (apps/worker/src/results/public-reason.ts). */
export { otherCallsigns } from '../../apps/worker/src/results/public-reason.js';
import { otherCallsigns } from '../../apps/worker/src/results/public-reason.js';

async function adjustCmd(c: CommandContext, a: Args): Promise<CommandResult> {
  const [, contestId, kind, call, x, y] = a.positional;
  if (!contestId || !call || !['disallow', 'points', 'disqualify'].includes(kind ?? '')) throw new UsageError(USAGE);
  if (kind === 'disallow' && !x) throw new UsageError('usage: results adjust <contest> disallow <CALL> <fingerprint> --public "…" --reason "…"');
  if (kind === 'points' && (!x || y === undefined))
    throw new UsageError('usage: results adjust <contest> points <CALL> <board> <±N> --public "…" --reason "…"');
  const reason = reasonOf(a);
  const publicReason = a.flags.get('public') ?? '';
  if (!publicReason.trim()) throw new UsageError('An adjustment needs --public "<reason shown to everyone>".');
  const others = otherCallsigns(publicReason, call);
  if (others.length && !a.flags.has('force-public')) {
    const warning = `The public reason names ${others.join(', ')}, which would show who ${call.toUpperCase()} worked.`;
    if (a.yes || !c.confirm || !(await c.confirm(`${warning} Keep it anyway?`)))
      return refused(`${warning} Put details of other stations in --note (private), or add --force-public.`);
  }
  const made = await makeAdjustment(c.db, {
    contestId,
    callsign: call,
    kind: kind as AdjustKind,
    publicReason,
    privateNote: a.flags.get('note') ?? null,
    actor: c.actor,
    reason,
    now: c.now,
    ...(kind === 'disallow' ? { fingerprint: x } : {}),
    ...(kind === 'points' ? { board: x, amount: Number(y!.replace('−', '-')) } : {}),
    ...(kind === 'disqualify' ? { board: x ?? null } : {}),
  });
  let rescored = '';
  if (made.kind === 'disallow' && made.phase === 'judging') {
    await runEntrantJobs(c.db, createD1RefStore(c.db), contestId, made.playerId, c.now);
    rescored = ` ${made.callsign} has been re-scored.`;
  }
  const pending = made.phase === 'correction' ? ' It is a pending correction: publish it with npm run results -- correct.' : '';
  return ok(`Adjustment ${made.id} made: ${made.callsign}, ${effectText(made, (b) => b)}.${rescored}${pending}`, made);
}

async function adjustmentsCmd(c: CommandContext, a: Args): Promise<CommandResult> {
  const row = await contestOf(c, a.positional[1]);
  const contest = JSON.parse(row.rules_json) as Contest;
  const title = (id: string) => contest.leaderboards.find((b) => b.id === id)?.title ?? id;
  const all = (await listAdjustments(c.db, row.id)).filter((x) => a.flags.has('all') || x.undoneAt === null);
  const state = (x: (typeof all)[number]) =>
    x.undoneAt !== null
      ? `undone (${x.undoReason ?? ''})`
      : x.publishedIn !== null
        ? `published in revision ${x.publishedIn}`
        : x.phase === 'correction'
          ? 'pending correction'
          : 'in force';
  const text = all.length
    ? table(
        ['Id', 'Entrant', 'Effect', 'Public reason', 'Private note', 'By', 'When', 'State'],
        all.map((x) => [
          x.id,
          x.callsign,
          effectText(x, title),
          x.publicReason,
          x.privateNote,
          x.madeBy,
          new Date(x.madeAt * 1000).toISOString().slice(0, 16),
          state(x),
        ]),
      )
    : `No adjustments in ${row.id}.`;
  return ok(text, all);
}

async function undoCmd(c: CommandContext, a: Args): Promise<CommandResult> {
  const [, contestId, idText] = a.positional;
  if (!contestId || !idText || !/^\d+$/.test(idText)) throw new UsageError('usage: results undo <contest> <adjustment-id> --reason "…"');
  const reason = reasonOf(a);
  const undone = await undoAdjustment(c.db, { contestId, id: Number(idText), actor: c.actor, reason, now: c.now });
  if (undone.kind === 'disallow' && undone.phase === 'judging') await runEntrantJobs(c.db, createD1RefStore(c.db), contestId, undone.playerId, c.now);
  return ok(`Adjustment ${undone.id} undone (${undone.callsign}, ${effectText(undone, (b) => b)}).`, undone);
}

async function awardsCmd(c: CommandContext, a: Args): Promise<CommandResult> {
  const row = await contestOf(c, a.positional[1]);
  const p = (await awardsPreview(c.db, row.id))!;
  const fun = await funBlock(c, row.id);
  return ok(
    previewText(p) +
      (fun
        ? `

${funPreviewText(fun)}`
        : ''),
    {
      contest: p.contest,
      awards: p.awards,
      disqualified: p.disqualified,
      results: p.results,
      ...(fun ? { fun } : {}),
    },
  );
}

/** 026: the fun awards preview as text, one line per kind (contracts/cli.md). */
const funState = (s: { enabled: boolean; leftOut: readonly string[] }) =>
  s.enabled
    ? `on (${s.leftOut.length ? `${FUN_KIND_IDS.length - s.leftOut.length}; left out: ${s.leftOut.join(', ')}` : `all ${FUN_KIND_IDS.length}`})`
    : 'off';

export function funPreviewText(p: FunPreview): string {
  const head = p.enabled
    ? `Fun awards for ${p.contestId}: ${funState(p)}`
    : `Fun awards for ${p.contestId}: off (switch them on with: results fun ${p.contestId} on --reason "…")`;
  const lines = p.kinds.map((k) => {
    const label = k.label.padEnd(18);
    if (!k.given) return `${label}not given: ${k.reason}`;
    const who = `${k.winners.map((w) => w.callsign).join(', ')}${k.winners.length > 1 ? ' (joint)' : ''}`;
    const runner = k.runnersUp.length ? `runner-up ${k.runnersUp.map((r) => r.callsign).join(', ')} (${k.runnersUp[0]!.measure})` : '';
    return `${label}${who.padEnd(22)} ${k.winners[0]!.figure.padEnd(36)} ${runner}`.trimEnd();
  });
  return [head, ...lines].join('\n');
}

async function funCmd(c: CommandContext, a: Args): Promise<CommandResult> {
  const row = await contestOf(c, a.positional[1]);
  const action = a.positional[2];
  if (action !== undefined) {
    if (action !== 'on' && action !== 'off') throw new UsageError(USAGE);
    const reason = reasonOf(a);
    const leftOut = (a.flags.get('leave-out') ?? '')
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    const unknown = leftOut.filter((k) => !isFunKind(k));
    if (unknown.length) throw new UsageError(`Unknown fun award ${unknown.join(', ')}. The kinds are: ${FUN_KIND_IDS.join(', ')}.`);
    const s = await setFunAwards(c.db, { contestId: row.id, enabled: action === 'on', leftOut, actor: c.actor, reason, now: c.now });
    return ok(`Fun awards for ${row.id}: ${funState(s)}.`, s);
  }
  const p = (await funPreview(c.db, createD1RefStore(c.db), row.id, c.now))!;
  if (p.entrants === 0) return refused(`${row.id} has no entrants with scores yet.`);
  return ok(funPreviewText(p), p);
}

/** 026: the fun preview, when the contest's fun awards are on (shown with the award preview). */
async function funBlock(c: CommandContext, contestId: string): Promise<FunPreview | null> {
  if (!(await funSettings(c.db, contestId)).enabled) return null;
  return funPreview(c.db, createD1RefStore(c.db), contestId, c.now);
}

/** Finalise and correct need the contest id typed back, unless --yes. */
async function typed(c: CommandContext, a: Args, id: string, text: string): Promise<boolean> {
  if (a.yes) return true;
  if (!c.ask) return false;
  return (await c.ask(`${text}\n\nType ${id} to publish these results:`)).trim() === id;
}

const funCertificates = (p: RevisionPlan) => p.certificates.filter((x) => (x.kind as string) === 'fun').length;

const planSummary = (p: RevisionPlan) =>
  `${p.rows.length} table row(s), ${p.awards.filter((x) => x.playerId !== null).length} award place(s), ${p.certificates.length} certificate(s)` +
  (p.fun.length ? `; ${p.fun.length} fun award(s), ${funCertificates(p)} fun certificate(s)` : '');

async function finaliseCmd(c: CommandContext, a: Args): Promise<CommandResult> {
  const reason = reasonOf(a);
  const row = await contestOf(c, a.positional[1]);
  const blockers = await finaliseBlockers(c.db, row.id);
  if (blockers.length) return refused(`Can't finalise ${row.id}: ${blockers.join(' ')}`, { error: 'CANNOT_FINALISE', reasons: blockers });
  const fun = await funBlock(c, row.id);
  const preview =
    previewText((await awardsPreview(c.db, row.id))!) +
    (fun
      ? `

${funPreviewText(fun)}`
      : '');
  if (!(await typed(c, a, row.id, preview))) return refused('Nothing was changed.');
  const plan = await finalise(c.db, { contestId: row.id, actor: c.actor, reason, now: c.now });
  return ok(`${preview}\n\nPublished ${row.id} results, revision 1: ${planSummary(plan)}. ${row.id} is final.`, {
    revision: 1,
    rows: plan.rows.length,
    awards: plan.awards.length,
    certificates: plan.certificates.length,
    funAwards: plan.fun.length,
    funCertificates: funCertificates(plan),
  });
}

async function correctCmd(c: CommandContext, a: Args): Promise<CommandResult> {
  const reason = reasonOf(a);
  const note = (a.flags.get('note') ?? '').trim();
  if (!note) throw new UsageError('A correction needs --note "<public changelog note>".');
  const row = await contestOf(c, a.positional[1]);
  const current = await currentRevision(c.db, row.id);
  const plan = await planCorrection(c.db, createD1RefStore(c.db), { contestId: row.id, now: c.now });
  // What changes against the current revision.
  const was = new Map(
    (
      await c.db
        .prepare('SELECT board, callsign, rank, total FROM result_rows WHERE contest_id = ?1 AND revision = ?2')
        .bind(row.id, current)
        .all<{ board: string; callsign: string; rank: number; total: number }>()
    ).results.map((r) => [`${r.board}|${r.callsign}`, r]),
  );
  const changes = plan.rows
    .filter((r) => {
      const w = was.get(`${r.board}|${r.callsign}`);
      return !w || w.rank !== r.rank || w.total !== r.total;
    })
    .map((r) => {
      const w = was.get(`${r.board}|${r.callsign}`);
      return `  ${r.board}: ${r.callsign} ${w ? `${w.total} (${w.rank}) → ` : ''}${r.total} (${r.rank})`;
    });
  const gone = [...was.values()]
    .filter((w) => !plan.rows.some((r) => r.board === w.board && r.callsign === w.callsign))
    .map((w) => `  ${w.board}: ${w.callsign} removed`);
  const text = [
    `Revision ${plan.revision} of ${row.id} (${plan.pending.length} pending correction(s)):`,
    ...(changes.length || gone.length ? [...changes, ...gone] : ['  no table changes']),
    '',
    previewText(plan.preview),
    plan.superseded.length ? `\n${plan.superseded.length} certificate(s) will be superseded.` : '',
  ].join('\n');
  if (!(await typed(c, a, row.id, text))) return refused('Nothing was changed.');
  await publishCorrection(c.db, plan, { actor: c.actor, reason, note, now: c.now });
  return ok(`${text}\n\nPublished ${row.id} results, revision ${plan.revision}: ${planSummary(plan)}.`, {
    revision: plan.revision,
    superseded: plan.superseded.length,
    funAwards: plan.fun.length,
    funCertificates: funCertificates(plan),
  });
}

export async function runCommand(c: CommandContext, argv: readonly string[]): Promise<CommandResult> {
  try {
    const a = parseArgs(argv);
    switch (a.positional[0]) {
      case 'status':
        return await status(c, a);
      case 'advance':
        return await advanceCmd(c, a);
      case 'adjust':
        return await adjustCmd(c, a);
      case 'adjustments':
        return await adjustmentsCmd(c, a);
      case 'undo':
        return await undoCmd(c, a);
      case 'awards':
        return await awardsCmd(c, a);
      case 'finalise':
        return await finaliseCmd(c, a);
      case 'correct':
        return await correctCmd(c, a);
      case 'fun':
        return await funCmd(c, a);
      case 'detail':
        // 034: loaded only when used, so the other commands never wait on it.
        return await (await import('./detail.js')).detailCmd(c, a);
      default:
        throw new UsageError(USAGE);
    }
  } catch (e) {
    if (e instanceof UsageError) return { code: 2, text: e.message, json: { error: e.message } };
    if (e instanceof NotFound) return refused(e.message);
    if (e && typeof e === 'object' && 'code' in e && 'message' in e)
      return refused(String((e as { message: string }).message), { error: (e as { code: string }).code });
    throw e;
  }
}
