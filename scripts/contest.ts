/**
 * Organiser CLI for rules documents (002 T026; grows in T033, T038, T049).
 *
 *   npm run contest -- score <rules.json> --log <file.adi> --entrant <CALL> [--cty <cty.dat>]
 *
 * --cty defaults to .cache/cty.dat (download the real AD1C file there; it is never committed),
 * falling back to the synthetic test file with a warning.
 */
import { existsSync, readFileSync } from 'node:fs';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { baseCallsign, isoUtc, normalizeQso, qsoFingerprint, resolveStation } from '@sdarc/radio-kit/ham';
import {
  compileContest,
  enrichQso,
  bonusCredits,
  checkSecrets,
  evaluateQso,
  explainQso,
  mapQso,
  reduceBoard,
  renderRules,
  rulesViewToMarkdown,
  validateContest,
  winnerKey,
  winnersOf,
} from '../packages/rules-engine/src/index.js';
import type { CandidateCredit, Contest, EngineQso, EntrantContext, RefData } from '../packages/rules-engine/src/index.js';
import { SHIPPED_LISTS, shippedSnapshot, validateShippedList } from '@worked-all/refdata';
import { isPrivatePath } from './admin/files.js';
import { runIfMain } from './lib/is-main.js';

const SYNTHETIC_CTY = 'contests/presets/__fixtures__/_shared/cty-test.dat';

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function loadRef(path: string | undefined): RefData {
  let file = path ?? '.cache/cty.dat';
  if (!existsSync(file)) {
    if (path) fail(`Country file not found: ${path}`);
    console.warn(`warning: ${file} not found; using the synthetic test country file (${SYNTHETIC_CTY}). Results for real logs will be incomplete.`);
    file = SYNTHETIC_CTY;
  }
  const table = parseCountryFile(readFileSync(file, 'utf8'), { source: file });
  // The lists shipped in contests/lists/ (003); a club's own lists (members) live in its database.
  const lists = Object.fromEntries(Object.keys(SHIPPED_LISTS).map((name) => [name, shippedSnapshot(name)]));
  return { countryTable: table, countryVersion: table.version?.date ?? 'unknown', lists };
}

/** Reads and validates the rules, loads the country file, and normalises the entrant's log. */
function load(argv: string[], command: string) {
  const [rulesPath] = argv;
  const logPath = arg(argv, 'log');
  const call = arg(argv, 'entrant')?.toUpperCase();
  if (!rulesPath || !logPath || !call) fail(`usage: npm run contest -- ${command} <rules.json> --log <file.adi> --entrant <CALL> [--cty <cty.dat>]`);
  const checked = validateContest(JSON.parse(readFileSync(rulesPath, 'utf8')));
  if (!checked.ok) fail(`${rulesPath} is not valid; run: npm run contest -- validate ${rulesPath}`);
  const contest: Contest = checked.contest;
  const ref = loadRef(arg(argv, 'cty'));
  const cc = compileContest(contest, ref);
  const entrant: EntrantContext = {
    entrantId: call,
    callsign: baseCallsign(call) ?? call,
    aliases: [],
    group: null,
    declarations: {},
    lists: [],
    firstUploadAt: null,
  };
  const parsed = parseAdif(readFileSync(logPath));
  let rejected = 0;
  const qsos: EngineQso[] = [];
  for (const r of parsed.records) {
    const n = normalizeQso(recordToQsoInput(r, { extended: true }));
    const s = n.ok ? resolveStation(n.qso, { callsign: entrant.callsign, aliases: [] }) : null;
    if (!n.ok || !s?.ok) {
      rejected++;
      continue;
    }
    qsos.push({ qso: n.qso, stationCall: s.stationCallsign, stationSource: s.source, fingerprint: qsoFingerprint(n.qso, s.stationBase) });
  }
  return { contest, ref, cc, entrant, parsed, qsos, rejected, call };
}

/** explain <rules> --log <adi> --entrant <CALL>: one line per QSO and leaderboard (002 T049). */
function explain(argv: string[]): void {
  const { cc, entrant, qsos } = load(argv, 'explain');
  const enriched = qsos.map((eq) => enrichQso(cc, eq));
  const winners = winnersOf(enriched.flatMap((e) => mapQso(cc, e, entrant)));
  const multi = cc.boards.filter((b) => !b.hidden).length > 1;
  for (const e of [...enriched].sort((a, b) => a.qsoAt - b.qsoAt || (a.fingerprint < b.fingerprint ? -1 : 1))) {
    const q = e.source.qso;
    const head = `${isoUtc(e.qsoAt).slice(0, 16).replace('T', ' ')}  ${q.workedCallsign.padEnd(12)} ${q.band.padEnd(5)} ${q.mode.padEnd(6)}`;
    for (const x of explainQso(cc, e, entrant, winners))
      console.log(`${head} ${x.outcome === 'counted' ? '✓' : '·'} ${multi ? `[${x.board}] ` : ''}${x.message}`);
  }
}

function score(argv: string[]): void {
  const { contest, ref, cc, entrant, parsed, qsos, rejected, call } = load(argv, 'score');

  const candidates: CandidateCredit[] = [];
  const reasons = new Map<string, number>();
  const bonus: CandidateCredit[] = [];
  for (const eq of qsos) {
    const enriched = enrichQso(cc, eq);
    for (const r of evaluateQso(cc, enriched, entrant)) {
      if (r.ok) candidates.push(r.credit);
      else reasons.set(r.code, (reasons.get(r.code) ?? 0) + 1);
    }
    // 016 (ADR-0022): places activated, merged like any credit.
    bonus.push(...bonusCredits(cc, enriched, entrant));
  }
  const ordinary = winnersOf(candidates);
  const duplicates = candidates.length - ordinary.size;
  const winners = winnersOf([...candidates, ...bonus]);

  console.log(`${contest.title}  ·  ${call}  ·  country file ${ref.countryVersion}`);
  console.log(`${parsed.records.length} log records, ${qsos.length} usable, ${rejected} rejected by normalisation\n`);
  for (const b of cc.boards) {
    const s = reduceBoard(cc, b.id, winners.values(), entrant);
    const parts = Object.entries(s.breakdown).map(([k, v]) => `${k} ${v}`);
    console.log(
      `${b.title}: ${s.total} point${s.total === 1 ? '' : 's'} from ${s.entities} ${contest.entity.labelPlural ?? contest.entity.label}${parts.length ? `  (${parts.join(' · ')})` : ''}`,
    );
    if (s.reachedAt !== null) console.log(`  final score reached ${isoUtc(s.reachedAt)}`);
  }
  console.log(`\nNot counted: ${duplicates} already credited${[...reasons].map(([k, v]) => `, ${v} ${k}`).join('')}`);
  console.log('\nCredits:');
  for (const c of [...ordinary.values()].sort((a, b) => a.qsoAt - b.qsoAt || winnerKey(a).localeCompare(winnerKey(b)))) {
    console.log(`  ${isoUtc(c.qsoAt)}  ${c.board.padEnd(10)} ${decodeURIComponent(c.key).padEnd(24)} +${c.points}`);
  }
}

/**
 * validate <files…> [--secrets <secrets.json>]: rules documents and shipped lists (003 T052); exit 1 if
 * any file has an error (002 T033). 023: --secrets also checks a secrets file against the contest it
 * names, and warns if git doesn't ignore its path (FR-016). Rules are never printed.
 */
async function validate(argv: string[]): Promise<void> {
  const secretsPath = arg(argv, 'secrets');
  const files = argv.filter((x, i) => x !== '--secrets' && argv[i - 1] !== '--secrets');
  if (files.length === 0) fail('usage: npm run contest -- validate <rules.json | list.json>… [--secrets <secrets.json>]');
  const contests = new Map<string, Contest>();
  let failed = 0;
  for (const file of files) {
    let doc: unknown;
    try {
      doc = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      console.log(`✗ ${file}\n    not valid JSON: ${(e as Error).message}`);
      failed++;
      continue;
    }
    if ((doc as { schema?: unknown } | null)?.schema === 'worked-all/list@1') {
      const listIssues = await validateShippedList(doc, file);
      console.log(`${listIssues.length ? '✗' : '✓'} ${file}`);
      for (const i of listIssues) console.log(`    error   ${i.path}: ${i.message}`);
      if (listIssues.length) failed++;
      continue;
    }
    const r = validateContest(doc);
    const issues = [...(r.ok ? [] : r.errors), ...r.warnings];
    console.log(`${r.ok ? '✓' : '✗'} ${file}`);
    for (const i of issues) console.log(`    ${i.severity === 'error' ? 'error  ' : 'warning'} ${i.path}: ${i.message}`);
    if (!r.ok) failed++;
    else contests.set(r.contest.id, r.contest);
  }
  if (secretsPath) {
    let doc: unknown;
    try {
      doc = JSON.parse(readFileSync(secretsPath, 'utf8'));
    } catch (e) {
      fail(`${secretsPath} isn't valid JSON: ${(e as Error).message}`);
    }
    const contest = contests.get(String((doc as { contest?: unknown } | null)?.contest ?? '')) ?? (contests.size === 1 ? [...contests.values()][0] : undefined);
    if (!contest) fail(`${secretsPath} names no contest among the files given.`);
    const problems = await checkSecrets(contest, doc);
    const errors = problems.filter((p) => p.severity === 'error');
    console.log(`${errors.length ? '✗' : '✓'} ${secretsPath} (secret bonuses for ${contest.id})${errors.length ? '' : ': every fingerprint matches'}`);
    if (!(await isPrivatePath(secretsPath)))
      console.log(
        "    warning SECRETS_PATH_NOT_IGNORED: git doesn't ignore this path; keep secrets files in data/private/contests/ so they are never committed",
      );
    for (const p of problems) console.log(`    ${p.severity === 'error' ? 'error  ' : 'warning'} ${p.code}${p.scope ? ` (${p.scope})` : ''}: ${p.message}`);
    if (errors.length) failed++;
  }
  if (failed) {
    console.log(`\n${failed} of ${files.length} file${files.length === 1 ? '' : 's'} failed validation`);
    process.exit(1);
  }
}

/** rules <file>: print the generated rules page as Markdown (002 T038). */
function rules(argv: string[]): void {
  const [file] = argv;
  if (!file) fail('usage: npm run contest -- rules <rules.json> [--cty <cty.dat>]');
  const checked = validateContest(JSON.parse(readFileSync(file, 'utf8')));
  if (!checked.ok) fail(`${file} is not valid; run: npm run contest -- validate ${file}`);
  process.stdout.write(rulesViewToMarkdown(renderRules(compileContest(checked.contest, loadRef(arg(argv, 'cty'))))));
}

const USAGE = `usage:
  npm run contest -- validate <rules.json | list.json>…
  npm run contest -- rules <rules.json> [--cty <cty.dat>]
  npm run contest -- score <rules.json> --log <file.adi> --entrant <CALL> [--cty <cty.dat>]
  npm run contest -- explain <rules.json> --log <file.adi> --entrant <CALL> [--cty <cty.dat>]`;

/** Runs one command (008: exported for `npm run admin -- contest …`). Failures exit the process. */
export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
  const [command, ...rest] = argv;
  switch (command) {
    case 'explain':
      explain(rest);
      break;
    case 'validate':
      await validate(rest);
      break;
    case 'rules':
      rules(rest);
      break;
    case 'score':
      score(rest);
      break;
    default:
      fail(USAGE);
  }
  return 0;
}

runIfMain(import.meta.url, main);
