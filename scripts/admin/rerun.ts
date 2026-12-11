/**
 * `npm run admin -- contest rerun <contest> --from <folder> [options]` (025 contracts/cli.md):
 * import members' logs into a finished contest, or with `--dry-run` report what that would do and
 * the scores it would give, writing nothing. The folder holds `entrants.json` and
 * `log-<CALL>[-<n>].adi`; the files are read here and never sent to the site.
 */
import type { Contest } from '@worked-all/rules-engine';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import type { Comparison, PublishedRow } from '../../apps/worker/src/rerun/compare.js';
import type { Problem } from '../../apps/worker/src/rerun/plan.js';
import { dryRun, runImport, type DryRunResult } from '../../apps/worker/src/rerun/run.js';
import { readSource, RerunError, type Source } from '../../apps/worker/src/rerun/source.js';
import { parseArgs, reasonOf, UsageError, type Args, type CommandResult } from './args.js';
import type { AdminContext } from './context.js';

/** Exit codes beyond 0 (done), 1 (refused) and 2 (usage). */
export const EXPECT_DIFFERS = 3;
export const BUDGET_STOP = 4;

const n = (x: number) => x.toLocaleString('en-GB');
const plural = (k: number, one: string, many = `${one}s`) => `${n(k)} ${k === 1 ? one : many}`;
const base = (p: string) => p.split(/[\\/]/).pop()!;

async function sourceOf(c: AdminContext, folder: string): Promise<Source> {
  if (!c.files) throw new UsageError('contest rerun needs file access.');
  const paths = await c.files.list(folder);
  const entrantsPath = paths.find((p) => base(p) === 'entrants.json');
  if (!entrantsPath) throw new RerunError('SOURCE_INVALID', `${folder} has no entrants.json.`);
  const logs: Record<string, string> = {};
  for (const p of paths.filter((x) => /\.adi$/i.test(x))) {
    const name = base(p);
    if (logs[name] !== undefined) throw new RerunError('SOURCE_INVALID', `Two logs are named ${name}.`);
    logs[name] = await c.readFile(p);
  }
  return readSource({ entrants: await c.readFile(entrantsPath), logs });
}

async function jsonFile<T>(c: AdminContext, path: string, what: string): Promise<T> {
  try {
    return JSON.parse(await c.readFile(path)) as T;
  } catch (e) {
    throw new UsageError(`Couldn't read ${what} ${path}: ${(e as Error).message}`);
  }
}

/** `--expect` rows: `{ callsign, period, score, board? }`; `month` (1-based) is taken for `period`. */
function publishedRows(raw: unknown, file: string): PublishedRow[] {
  if (!Array.isArray(raw)) throw new UsageError(`${file} must be a list of { "callsign", "period", "score", "board"? }.`);
  return raw.map((r: Record<string, unknown>, i) => {
    const period = r.period ?? (typeof r.month === 'string' && /^\d+$/.test(r.month) ? Number(r.month) : r.month);
    if (typeof r.callsign !== 'string' || (typeof period !== 'string' && typeof period !== 'number') || typeof r.score !== 'number')
      throw new UsageError(`${file} row ${i + 1} needs a callsign, a period (or month) and a score.`);
    return { callsign: r.callsign, period, score: r.score, ...(typeof r.board === 'string' ? { board: r.board } : {}) };
  });
}

function refusalLines(problems: readonly Problem[]): string[] {
  return problems.map((p) => `  ✗ ${p.code}: ${p.message}`);
}

function comparisonLines(cmp: Comparison, file: string): string[] {
  const lines = [`Published results (${base(file)}): ${n(cmp.matched)} of ${n(cmp.total)} match.`];
  for (const d of cmp.differences)
    lines.push(
      `  ${d.callsign.padEnd(9)} ${d.period.padEnd(5)} ${d.published === null ? 'not in the published results' : `published ${n(d.published)}`}, site ${d.site === null ? 'none' : n(d.site)}${d.board === '' ? '' : ` (board ${d.board})`}`,
    );
  return lines;
}

function scoreLines(r: DryRunResult): string[] {
  if (!r.scores.length) return [];
  const cols = r.periods;
  const width = Math.max(8, ...r.scores.map((s) => s.callsign.length));
  const lines = [
    `Scores (board ${r.board}${cols.length ? ', by period' : ''}):`,
    `  ${'callsign'.padEnd(width)} ${cols.map((p) => p.padStart(5)).join(' ')} ${'total'.padStart(7)}`,
  ];
  for (const s of r.scores) {
    const b = s.boards.find((x) => x.board === r.board);
    const cells = cols.map((p) => (b?.breakdown[p] ? n(b.breakdown[p]) : '-').padStart(5));
    lines.push(`  ${s.callsign.padEnd(width)} ${cells.join(' ')} ${n(b?.total ?? 0).padStart(7)}`);
  }
  return lines;
}

function report(r: DryRunResult, folder: string, expectFile: string | undefined): string {
  const p = r.plan;
  const created = p.entrants.filter((e) => e.account === 'new').length;
  const lines = [
    `Re-run of ${p.contest.id} (${p.contest.title}), ${p.contest.stored ? p.contest.status : 'not registered yet'}, from ${folder} (dry run)`,
    '',
    `Entrants: ${n(p.entrants.length)} (${plural(created, 'new record')}, ${plural(p.entrants.length - created, 'existing account')}), ${p.entrants.every((e) => e.eligible) ? 'all eligible' : `${n(p.entrants.filter((e) => !e.eligible).length)} not eligible`}`,
  ];
  for (const e of p.entrants) {
    const refused = Object.entries(e.refused);
    const total = refused.reduce((a, [, k]) => a + k, 0);
    lines.push(
      `  ${e.callsign.padEnd(9)} ${e.account.padEnd(9)} ${(e.group ?? '-').padEnd(9)} ${plural(e.accepted.length, 'contact')}, ${n(total)} refused${total ? ` (${refused.map(([code, k]) => `${code} ${n(k)}`).join(', ')})` : ''}${e.alreadyStored ? `, ${n(e.alreadyStored)} already stored` : ''}${e.newAliases.length ? `; alias ${e.newAliases.join(', ')} approved by the import` : ''}${e.eligible ? '' : `: ${e.rule}`}`,
    );
  }
  const none = (xs: readonly string[]) => (xs.length ? xs.join(', ') : 'none');
  lines.push(
    `Logs without an entrant: ${none(p.unmatched.logs)}.  Entrants without a log: ${none(p.unmatched.entrants)}.`,
    `Other contests these contacts count for: ${p.otherContests.length ? p.otherContests.join(', ') : 'none'}.`,
    '',
    `Contacts: ${n(p.toStore)} to store, ${n(p.refused)} refused, ${n(p.alreadyStored)} already stored`,
    `Writes: about ${n(r.writes.estimate)} rows; today's budget left ${n(r.writes.budgetLeft)}, so ${r.writes.runs === 1 ? '1 run (UTC day)' : `about ${n(r.writes.runs)} runs (UTC days)`}`,
  );
  const scores = scoreLines(r);
  if (scores.length) lines.push('', ...scores);
  if (r.comparison) lines.push('', ...comparisonLines(r.comparison, expectFile!));
  if (p.problems.length) lines.push('', 'Problems (a real run would refuse):', ...refusalLines(p.problems));
  lines.push('', 'Nothing was written (dry run).');
  return lines.join('\n');
}

function jsonOf(r: DryRunResult) {
  const p = r.plan;
  return {
    contest: p.contest,
    dryRun: true,
    entrants: p.entrants.map((e) => ({
      callsign: e.callsign,
      account: e.account,
      group: e.group,
      eligible: e.eligible,
      ...(e.rule ? { rule: e.rule } : {}),
      contacts: e.accepted.length,
      alreadyStored: e.alreadyStored,
      refused: e.refused,
    })),
    otherContests: p.otherContests,
    problems: p.problems,
    totals: { toStore: p.toStore, refused: p.refused, alreadyStored: p.alreadyStored },
    writes: r.writes,
    board: r.board,
    periods: r.periods,
    scores: r.scores,
    ...(r.comparison ? { comparison: r.comparison } : {}),
  };
}

function options(a: Args) {
  const folder = a.get('from');
  if (!folder) throw new UsageError('contest rerun needs --from <folder> (entrants.json and log-<CALL>.adi files).');
  const rules = a.get('rules');
  const contestId = a.positional[0];
  if (!contestId && !rules) throw new UsageError('contest rerun needs the contest id (or --rules <file> with --dry-run).');
  if (rules && !a.has('dry-run')) throw new UsageError('--rules is for a dry run before the contest is registered; register it, then run without --rules.');
  return { folder, rules, contestId };
}

export async function contestRerun(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  const o = options(a);
  try {
    const source = await sourceOf(c, o.folder);
    const expectFile = a.get('expect');
    const expected = expectFile ? publishedRows(await jsonFile<unknown>(c, expectFile, 'the published results'), expectFile) : undefined;
    const rules = o.rules ? await jsonFile<Contest>(c, o.rules, 'the rules file') : undefined;
    const input = {
      contestId: o.contestId ?? rules!.id,
      source,
      now: c.now,
      restore: a.all('restore'),
      alsoCountsFor: a.all('also-counts-for'),
      ...(rules ? { rules } : {}),
    };
    if (a.has('dry-run')) {
      const r = await dryRun(c.db, createD1RefStore(c.db), { ...input, ...(expected ? { expect: expected } : {}) });
      const code = r.plan.problems.length ? 1 : r.comparison?.differences.length ? EXPECT_DIFFERS : 0;
      return { code, text: report(r, o.folder, expectFile), json: jsonOf(r) };
    }
    const reason = reasonOf(a);
    const note = a.get('note')?.trim();
    if (note !== undefined && (note.length < 1 || note.length > 300)) throw new UsageError('A note is 1 to 300 characters.');
    const r = await runImport(c.db, createD1RefStore(c.db), { ...input, organiser: c.actor, reason, ...(note ? { note } : {}) });
    if (!r.ok)
      return {
        code: 1,
        text: [`Re-run of ${r.plan.contest.id} refused; nothing was written.`, ...refusalLines(r.plan.problems)].join('\n'),
        json: { contest: r.plan.contest, problems: r.plan.problems },
      };
    const lines = [
      `Re-run of ${r.plan.contest.id} (${r.plan.contest.title}) from ${o.folder}`,
      `Stored ${plural(r.stored, 'contact')} (${plural(r.created, 'new record')}, ${plural(r.entered, 'new entry', 'new entries')}); ${n(r.rowsWritten)} rows written today.`,
      r.done
        ? `Rebuilt ${r.plan.contest.id}: ${plural(r.rebuilt, 'entrant')} scored.`
        : `Stopped for today's write budget: ${n(r.rowsWritten)} rows written; run the same command after 00:00 UTC to carry on.`,
    ];
    return {
      code: r.done ? 0 : BUDGET_STOP,
      text: lines.join('\n'),
      json: {
        contest: r.plan.contest,
        dryRun: false,
        done: r.done,
        stoppedForBudget: r.stoppedForBudget,
        ...(r.resumesAt ? { resumesAt: r.resumesAt } : {}),
        rowsWritten: r.rowsWritten,
        created: r.created,
        entered: r.entered,
        stored: r.stored,
        rebuilt: r.rebuilt,
      },
    };
  } catch (e) {
    if (e instanceof RerunError) return { code: 1, text: `✗ ${e.code}: ${e.message}`, json: { error: e.message, code: e.code } };
    throw e;
  }
}
