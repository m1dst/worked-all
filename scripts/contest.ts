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
import { compileContest, enrichQso, evaluateQso, reduceBoard, winnerKey, winnersOf } from '../packages/rules-engine/src/index.js';
import type { CandidateCredit, Contest, EngineQso, EntrantContext, RefData } from '../packages/rules-engine/src/index.js';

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
  return { countryTable: table, countryVersion: table.version?.date ?? 'unknown', lists: {} };
}

function score(argv: string[]): void {
  const [rulesPath] = argv;
  const logPath = arg(argv, 'log');
  const call = arg(argv, 'entrant')?.toUpperCase();
  if (!rulesPath || !logPath || !call) fail('usage: npm run contest -- score <rules.json> --log <file.adi> --entrant <CALL> [--cty <cty.dat>]');
  const contest = JSON.parse(readFileSync(rulesPath, 'utf8')) as Contest;
  const ref = loadRef(arg(argv, 'cty'));
  const cc = compileContest(contest, ref);
  const entrant: EntrantContext = { entrantId: call, callsign: baseCallsign(call) ?? call, aliases: [], swl: false, group: null, declarations: {}, lists: [], firstUploadAt: null };

  const parsed = parseAdif(readFileSync(logPath));
  let rejected = 0;
  const qsos: EngineQso[] = [];
  for (const r of parsed.records) {
    const n = normalizeQso(recordToQsoInput(r, { extended: true }));
    if (!n.ok) {
      rejected++;
      continue;
    }
    const s = resolveStation(n.qso, { callsign: entrant.callsign, aliases: [] });
    if (!s.ok) {
      rejected++;
      continue;
    }
    qsos.push({ qso: n.qso, stationCall: s.stationCallsign, stationSource: s.source, fingerprint: qsoFingerprint(n.qso, s.stationBase) });
  }

  const candidates: CandidateCredit[] = [];
  const reasons = new Map<string, number>();
  for (const eq of qsos) {
    for (const r of evaluateQso(cc, enrichQso(cc, eq), entrant)) {
      if (r.ok) candidates.push(r.credit);
      else reasons.set(r.code, (reasons.get(r.code) ?? 0) + 1);
    }
  }
  const winners = winnersOf(candidates);
  const duplicates = candidates.length - winners.size;

  console.log(`${contest.title}  ·  ${call}  ·  country file ${ref.countryVersion}`);
  console.log(`${parsed.records.length} log records, ${qsos.length} usable, ${rejected} rejected by normalisation\n`);
  for (const b of cc.boards) {
    const s = reduceBoard(cc, b.id, winners.values(), entrant);
    const parts = Object.entries(s.breakdown).map(([k, v]) => `${k} ${v}`);
    console.log(`${b.title}: ${s.total} point${s.total === 1 ? '' : 's'} from ${s.entities} ${contest.entity.labelPlural ?? contest.entity.label}${parts.length ? `  (${parts.join(' · ')})` : ''}`);
    if (s.reachedAt !== null) console.log(`  final score reached ${isoUtc(s.reachedAt)}`);
  }
  console.log(`\nNot counted: ${duplicates} already credited${[...reasons].map(([k, v]) => `, ${v} ${k}`).join('')}`);
  console.log('\nCredits:');
  for (const c of [...winners.values()].sort((a, b) => a.qsoAt - b.qsoAt || winnerKey(a).localeCompare(winnerKey(b)))) {
    console.log(`  ${isoUtc(c.qsoAt)}  ${c.board.padEnd(10)} ${decodeURIComponent(c.key).padEnd(24)} +${c.points}`);
  }
}

const [command, ...rest] = process.argv.slice(2);
switch (command) {
  case 'score':
    score(rest);
    break;
  default:
    fail('usage: npm run contest -- score <rules.json> --log <file.adi> --entrant <CALL> [--cty <cty.dat>]');
}
