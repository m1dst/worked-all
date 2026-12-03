/**
 * `npx tsx scripts/acceptance/wae-2025.ts [<dir>]` (014 AC2, FR-004; research R8). Replaces 002 T082's
 * planned `scripts/wae2025-reproduce.ts`.
 *
 * It scores WAE 2025 logs with the `wae-2025` preset and compares each entrant with the published
 * table. Every difference must be attributed:
 * - to today's data and conventions (D11), or
 * - to a known cause, or
 * - be reported.
 *
 * The data is private and lives only in `data/private/wae-2025/` (never committed):
 * - `entrants.json`, as a preset fixture;
 * - `log-<CALL>.adi`;
 * - `cty.dat`, the country file to score with;
 * - `published.csv` (`callsign,total`);
 * - optionally `attributions.json` (`{ "<CALL>": { "label": "<label>", "note": "…" } }`).
 *
 * The comparison is written to `<dir>/comparison.md` only. Without the folder it reports
 * "not available here" and exits 0.
 * The last output line is JSON for `npm run acceptance`: `{ "outcome": "...", "detail": "..." }`.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Contest } from '@worked-all/rules-engine';
import { fullResults } from '../../packages/rules-engine/test/helpers/fixtures.js';
import { fixtureFrom } from '../../packages/rules-engine/test/helpers/pipeline.js';
import { runIfMain } from '../lib/is-main.js';

export const DEFAULT_DIR = join('data', 'private', 'wae-2025');
export const UNAVAILABLE = 'not available here: no WAE 2025 data on this computer (D4; 002 T082)';
/** The causes a difference may be attributed to (WORKED_ALL_SPEC §13 AC2). */
export const LABELS = {
  'country-file': "today's country file (D11): an entity or continent changed since 2025",
  'mode-groups': "today's mode groups (D11)",
  'log-differs': 'the log available now differs from the one scored in 2025',
  'published-error': 'the published table was wrong (confirmed by the organiser)',
  'bug-fixed': 'a bug, now fixed (name the commit in the note)',
} as const;
export type Label = keyof typeof LABELS;

export interface Row {
  callsign: string;
  published: number | null;
  scored: number | null;
  difference: number;
  label: Label | null;
  note: string;
}

export function parsePublished(csv: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const [call, total] = line.split(',').map((x) => x.trim());
    if (call && total) out.set(call.toUpperCase(), Number(total));
  }
  return out;
}

export function compare(
  published: ReadonlyMap<string, number>,
  scored: ReadonlyMap<string, number>,
  attributions: Record<string, { label: string; note?: string }>,
): Row[] {
  const calls = [...new Set([...published.keys(), ...scored.keys()])].sort();
  return calls
    .map((callsign) => {
      const p = published.get(callsign) ?? null;
      const s = scored.get(callsign) ?? null;
      const a = attributions[callsign];
      const label = a && a.label in LABELS ? (a.label as Label) : null;
      return { callsign, published: p, scored: s, difference: (s ?? 0) - (p ?? 0), label, note: a?.note ?? '' };
    })
    .filter((r) => r.difference !== 0 || r.published === null || r.scored === null);
}

/** Scores the folder's logs with the wae-2025 preset: each entrant's overall total. */
function scoreFolder(dir: string): Map<string, number> {
  const contest = JSON.parse(readFileSync(join('contests', 'presets', 'wae-2025.json'), 'utf8')) as Contest;
  const entrants = readFileSync(join(dir, 'entrants.json'), 'utf8');
  const logs: Record<string, string> = {};
  for (const f of readdirSync(dir)) {
    const m = /^log-(.+)\.adi$/.exec(f);
    if (m) logs[m[1]!.toUpperCase()] = readFileSync(join(dir, f), 'utf8');
  }
  const fixture = fixtureFrom(contest, { entrants, lists: [], logs, cty: readFileSync(join(dir, 'cty.dat'), 'utf8') });
  const overall = (fullResults(fixture) as { boards: Record<string, Record<string, { total: number }>> }).boards.overall ?? {};
  return new Map(Object.entries(overall).map(([call, r]) => [call, r.total]));
}

export interface RunResult {
  outcome: 'passed' | 'failed' | 'unavailable';
  detail: string;
  rows: Row[];
}

export function runWae2025(dir: string, score: (dir: string) => Map<string, number> = scoreFolder): RunResult {
  if (!existsSync(join(dir, 'published.csv'))) return { outcome: 'unavailable', detail: UNAVAILABLE, rows: [] };
  const published = parsePublished(readFileSync(join(dir, 'published.csv'), 'utf8'));
  const attrFile = join(dir, 'attributions.json');
  const attributions = existsSync(attrFile) ? (JSON.parse(readFileSync(attrFile, 'utf8')) as Record<string, { label: string; note?: string }>) : {};
  const rows = compare(published, score(dir), attributions);
  const open = rows.filter((r) => !r.label);
  const md = [
    '# WAE 2025: the published table against a re-score (private)',
    '',
    `${published.size} entrants published; ${rows.length} differ; ${open.length} not attributed.`,
    '',
    '| Callsign | Published | Re-scored | Difference | Cause | Note |',
    '|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.callsign} | ${r.published ?? '—'} | ${r.scored ?? '—'} | ${r.difference} | ${r.label ? LABELS[r.label] : '**not attributed**'} | ${r.note} |`,
    ),
    '',
  ].join('\n');
  writeFileSync(join(dir, 'comparison.md'), md);
  return open.length
    ? { outcome: 'failed', detail: `${open.length} difference(s) not attributed (see ${join(dir, 'comparison.md')})`, rows }
    : { outcome: 'passed', detail: `${published.size} entrants; ${rows.length} difference(s), all attributed`, rows };
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const r = runWae2025(resolve(argv[0] ?? DEFAULT_DIR));
  console.log(r.outcome === 'unavailable' ? r.detail : `WAE 2025: ${r.detail}`);
  console.log(JSON.stringify({ outcome: r.outcome, detail: r.detail }));
  return r.outcome === 'failed' ? 1 : 0;
}

runIfMain(import.meta.url, main);
