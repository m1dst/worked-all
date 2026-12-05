/**
 * Imports the SDARC Scrabble 2026 QSO export (real members' logs, 2026) as a private replay data set
 * for the rules engine (002 T082-style real-data check). Output goes to data/private/scrabble-2026/,
 * which is git-ignored: these are identifiable logs and are never committed.
 *
 *   npm run real-data:import -- "<path to SDARC Scrabble 2026 - Qso.csv>"
 *   npm run real-data:import -- --league "<path to the club site's src/data/scrabble-2026.json>"
 *
 * The second form (023 T019) only copies the published 2026 league table, [{ callsign, month,
 * score }], to data/private/scrabble-2026/league.json, leaving everything else as it is. The
 * real-data test compares the scrabble-2026 preset's monthly scores with it.
 *
 * Writes:
 *   entrants.json, lists/members.json, log-<CALL>.adi   (as the website would receive them)
 *   oracle.json                                          (expected results, see below)
 *
 * The oracle is independent of the engine: it imports nothing from the rules engine or from
 * radio-kit's resolvers, and uses the Scrabble system's own per-QSO columns (CountryName,
 * Continent, CqZone, ItuZone, Prefix, IsMember), which came from SdarcFunctions'
 * PrefixProcessorService. Its counting rules are written out plainly here, one per preset.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { adif } from '@sdarc/radio-kit/testing';
import { csvRecords, parseCsv } from '@worked-all/refdata';

const OUT = 'data/private/scrabble-2026';
if (process.argv[2] === '--league') {
  const from = process.argv[3];
  if (!from) throw new Error('usage: import-scrabble.ts --league <scrabble-2026.json>');
  const rows = JSON.parse(readFileSync(from, 'utf8')) as unknown;
  const ok = Array.isArray(rows) && rows.every((r) => r && typeof r.callsign === 'string' && Number.isInteger(Number(r.month)) && Number.isInteger(r.score));
  if (!ok) throw new Error(`${from} isn't a league table of { callsign, month, score } rows`);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/league.json`, JSON.stringify(rows, null, 1));
  console.log(`Copied ${(rows as unknown[]).length} league rows to ${OUT}/league.json`);
  process.exit(0);
}
const csvPath = process.argv[2];
if (!csvPath) throw new Error('usage: import-scrabble.ts <csv>');

// The shared RFC 4180 reader (003 T017); this export is ~41k rows, so the sheet limits are raised.
const table = parseCsv(readFileSync(csvPath, 'utf8'), { maxBytes: 100_000_000, maxRows: 1_000_000 });
const rows = csvRecords({ header: table.header, rows: table.rows.filter((r) => r.length > 1) });

// --- Oracle rules (independent of the engine) ---------------------------------------------------
// A licence callsign, including special-event calls (LY100RADIO) and digit-led ones (4UNR): club decision 2026-12-01.
const VALID_CALL = /^(?:[A-Z0-9]{1,4}[0-9][A-Z0-9]{0,7}[A-Z]|[0-9][A-Z]{2,5})$/;
/** Base callsign: the longest `/`-separated part that looks like a licence callsign. */
const base = (call: string) =>
  call
    .toUpperCase()
    .split('/')
    .filter((p) => VALID_CALL.test(p))
    .sort((a, b) => b.length - a.length)[0] ?? null;
const usableMode = (m: string) => /^[A-Z0-9][A-Z0-9-]{0,19}$/.test(m.toUpperCase());
const VOICE = new Set(['SSB', 'USB', 'LSB', 'AM', 'FM', 'DIGITALVOICE']);
const modeGroup = (m: string) => (m === 'CW' ? 'CW' : VOICE.has(m) ? 'VOICE' : 'DATA');
// Members 2022's own groups.
const wamMode = (m: string) =>
  ['SSB', 'USB', 'LSB'].includes(m) ? 'SSB' : m === 'CW' ? 'CW' : ['FM', 'DIGITALVOICE', 'DMR', 'DSTAR', 'C4FM', 'FREEDV', 'M17'].includes(m) ? 'FM' : 'DATA';
const wamBand = (b: string) => (['6m', '4m', '2m'].includes(b) ? 'VHF' : b === '70cm' ? 'UHF' : ['33cm', '23cm', '13cm'].includes(b) ? 'SHF' : 'HF');
const LOCATOR = /^[A-R]{2}[0-9]{2}([A-X]{2}([0-9]{2})?)?$/;

const entrantCalls = [...new Set(rows.map((r) => r.PartitionKey!))].sort();
const usableEntrants = entrantCalls.filter((c) => VALID_CALL.test(c));
const skippedEntrants = entrantCalls.filter((c) => !VALID_CALL.test(c));
const memberBases = new Set([
  ...usableEntrants,
  ...rows
    .filter((r) => r.IsMember === 'true')
    .map((r) => base(r.Callsign!))
    .filter((b): b is string => !!b),
]);

type Sets = Record<string, Record<string, Set<string>>>; // board → entrant → keys
const boards: Sets = {};
const add = (board: string, who: string, key: string) => ((boards[board] ??= {})[who] ??= new Set()).add(key);

const calls: Record<string, { country: string; primaryPrefix: string; continent: string; cq: number; itu: number; prefix: string }> = {};
const logs: Record<string, Record<string, string>[]> = {};
/** Per-QSO facts for the test's adjusted comparison: entrant, call, band, mode group, date, prefix initial, square, member key. */
const qsos: Array<{ w: string; c: string; b: string; m: string; d: string; p?: string; g?: string; k?: string }> = [];
let unusable = 0;

for (const r of rows) {
  const who = r.PartitionKey!;
  if (!usableEntrants.includes(who)) continue;
  const call = r.Callsign!.toUpperCase();
  const mode = r.Mode!.toUpperCase();
  const band = r.BandTx!.toLowerCase();
  const date = r.QsoDate!.slice(0, 10);
  calls[call] ??= {
    country: r.CountryName!,
    primaryPrefix: r.PrimaryPrefix!,
    continent: r.Continent!,
    cq: Number(r.CqZone),
    itu: Number(r.ItuZone),
    prefix: r.Prefix!,
  };

  (logs[who] ??= []).push({
    STATION_CALLSIGN: who,
    CALL: call,
    QSO_DATE: date.replaceAll('-', ''),
    TIME_ON: r.QsoDate!.slice(11, 19).replaceAll(':', ''),
    BAND: band,
    ...(r.BandRx && r.BandRx !== r.BandTx ? { BAND_RX: r.BandRx.toLowerCase() } : {}),
    ...(r.Frequency && r.Frequency !== '0' ? { FREQ: r.Frequency } : {}),
    MODE: r.Mode!,
    ...(r.GridSquare ? { GRIDSQUARE: r.GridSquare } : {}),
    ...(r.MyGridSquare ? { MY_GRIDSQUARE: r.MyGridSquare } : {}),
    ...(r.RstSent ? { RST_SENT: r.RstSent } : {}),
    ...(r.RstRcvd ? { RST_RCVD: r.RstRcvd } : {}),
    ...(r.PowerTx && r.PowerTx !== '0' ? { TX_PWR: r.PowerTx } : {}),
  });

  const worked = base(call);
  if (!usableMode(mode) || !worked) {
    unusable++;
    continue;
  }
  const mg = modeGroup(mode);
  // Worked All Europe: a European country (by the Scrabble system's continent), per band per mode group.
  if (r.Continent === 'EU' && worked !== 'G8SRC') add('wae/overall', who, `${r.CountryName}|${band}|${mg}`);
  // Squares: the first four characters of a valid locator.
  // An FT8 sign-off saved as the locator is not one (club decision, 2026-12-01).
  const grid = r.GridSquare!.toUpperCase() === 'RR73' ? '' : r.GridSquare!.toUpperCase();
  if (LOCATOR.test(grid)) add('was/overall', who, grid.slice(0, 4));
  const memberKey = memberBases.has(worked) ? `${worked}|${wamMode(mode)}|${wamBand(band)}|${date}` : undefined;
  qsos.push({
    w: who,
    c: call,
    b: band,
    m: mg,
    d: date,
    ...(r.Prefix ? { p: r.Prefix[0]! } : {}),
    ...(LOCATOR.test(grid) ? { g: grid.slice(0, 4) } : {}),
    ...(memberKey ? { k: memberKey } : {}),
  });
  // Members: a member's base callsign, per mode group, band group and UTC day.
  if (memberKey) add('wam/overall', who, memberKey);
  // Prefix initials (2019): the first character of the prefix, on the CW/phone and data boards.
  // (The Scrabble "Prefix" column is the country-file prefix that matched, not the WPX prefix, so it
  // can't check Prefixes 2020; its first character is the same either way.)
  if (r.Prefix) add(`wap-2019/${mg === 'DATA' ? 'mgm' : 'cw-phone-100w'}`, who, r.Prefix[0]!);
}

const totals = Object.fromEntries(
  Object.entries(boards).map(([b, byWho]) => [
    b,
    Object.fromEntries(
      Object.entries(byWho)
        .sort(([a], [z]) => a.localeCompare(z))
        .map(([w, keys]) => [w, keys.size]),
    ),
  ]),
);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/lists`, { recursive: true });
writeFileSync(
  `${OUT}/entrants.json`,
  JSON.stringify(
    usableEntrants.map((callsign) => ({ callsign, lists: ['members'], declarations: { power: '100W' } })),
    null,
    2,
  ),
);
writeFileSync(
  `${OUT}/lists/members.json`,
  JSON.stringify({ name: 'members', version: 'scrabble-2026', entries: [...memberBases].sort().map((value) => ({ value })) }, null, 2),
);
for (const [who, recs] of Object.entries(logs)) writeFileSync(`${OUT}/log-${who}.adi`, adif(recs, `SDARC Scrabble 2026 export, ${who}`));
writeFileSync(
  `${OUT}/oracle.json`,
  JSON.stringify({ source: 'SDARC Scrabble 2026 - Qso.csv', rows: rows.length, skippedEntrants, unusable, totals, calls, qsos }, null, 1),
);

console.log(
  `${rows.length} rows, ${usableEntrants.length} entrants (skipped: ${skippedEntrants.join(', ') || 'none'}), ${Object.keys(calls).length} distinct calls, ${unusable} unusable QSOs`,
);
console.log(`members list: ${memberBases.size} callsigns`);
for (const [b, t] of Object.entries(totals)) console.log(`  ${b}: ${Object.keys(t).length} entrants, top ${Math.max(...Object.values(t))}`);
