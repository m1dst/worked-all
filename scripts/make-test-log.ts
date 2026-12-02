/**
 * Writes a deterministic, synthetic ADIF log for tests and benches (005 T002). No real people:
 * callsigns are random suffixes on the prefixes of the synthetic country file
 * `packages/refdata/test/fixtures/cty-newer.dat`.
 *
 *   npx tsx scripts/make-test-log.ts --count 1200 --seed 1 --call G4OED --out apps/worker/test/fixtures/logs/g4oed-1200.adi
 *   … --drop 20   leaves out 20 distinct in-period contacts (for replace tests)
 *
 * Mix: European and other continents; 2027 dates (5% in 2026); bands 160m–70cm; SSB, CW, FT8, FM;
 * 3% exact duplicates; 2% logged by another station; locators on 60%.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface TestLogOptions {
  count: number;
  seed?: number;
  call?: string;
  drop?: number;
}

/** mulberry32: small, deterministic PRNG. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Prefixes from the synthetic country file, weighted towards Europe. */
const PREFIXES = [
  ['DL1', 'JO62'],
  ['DJ2', 'JO40'],
  ['DK5', 'JO31'],
  ['G4', 'IO91'],
  ['M0', 'IO83'],
  ['2E0', 'IO92'],
  ['GM3', 'IO85'],
  ['I2', 'JN45'],
  ['F5', 'JN18'],
  ['EA4', 'IN80'],
  ['PA3', 'JO22'],
  ['UA3', 'KO85'],
  ['R9X', 'LO68'],
  ['Z61', 'KN02'],
  ['EA8', 'IL18'],
  ['UA9', 'MO06'],
  ['PY2', 'GG66'],
  ['P29', 'QI30'],
  ['K1', 'FN42'],
  ['VE3', 'FN03'],
] as const;
const BANDS = ['160m', '80m', '40m', '20m', '15m', '10m', '6m', '2m', '70cm'];
const MODES = ['SSB', 'CW', 'FT8', 'FM'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

interface Rec {
  CALL: string;
  QSO_DATE: string;
  TIME_ON: string;
  BAND: string;
  MODE: string;
  STATION_CALLSIGN: string;
  GRIDSQUARE?: string;
}

export function makeTestRecords(o: TestLogOptions): Rec[] {
  const r = prng(o.seed ?? 1);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const me = (o.call ?? 'G4OED').toUpperCase();
  const out: Rec[] = [];
  while (out.length < o.count) {
    if (out.length > 0 && r() < 0.03) {
      out.push({ ...out[Math.floor(r() * out.length)]! });
      continue;
    }
    const [prefix, grid] = pick(PREFIXES);
    const suffixLen = 2 + Math.floor(r() * 2);
    let suffix = '';
    for (let i = 0; i < suffixLen; i++) suffix += LETTERS[Math.floor(r() * 26)];
    const before2027 = r() < 0.05;
    const day = Math.floor(r() * (before2027 ? 60 : 333)); // 2027: 1 Jan – 29 Nov (WAE 2027 ends 1 Dec)
    const date = new Date(Date.UTC(before2027 ? 2026 : 2027, before2027 ? 10 : 0, 1 + day, Math.floor(r() * 24), Math.floor(r() * 60)));
    const p2 = (n: number) => String(n).padStart(2, '0');
    const rec: Rec = {
      CALL: `${prefix}${suffix}`,
      QSO_DATE: `${date.getUTCFullYear()}${p2(date.getUTCMonth() + 1)}${p2(date.getUTCDate())}`,
      TIME_ON: `${p2(date.getUTCHours())}${p2(date.getUTCMinutes())}00`,
      BAND: pick(BANDS),
      MODE: pick(MODES),
      STATION_CALLSIGN: r() < 0.02 ? 'G0OTH' : me,
    };
    if (r() < 0.6) rec.GRIDSQUARE = grid;
    out.push(rec);
  }
  if (o.drop) {
    // Leave out `drop` distinct contacts that fall in 2027 and are logged by the entrant, spread evenly.
    const key = (x: Rec) => `${x.STATION_CALLSIGN}|${x.CALL}|${x.QSO_DATE}${x.TIME_ON}|${x.BAND}|${x.MODE}`;
    const counts = new Map<string, number>();
    for (const x of out) counts.set(key(x), (counts.get(key(x)) ?? 0) + 1);
    const eligible = out.filter((x) => x.QSO_DATE.startsWith('2027') && x.STATION_CALLSIGN === me && counts.get(key(x)) === 1);
    const step = Math.floor(eligible.length / o.drop);
    const dropped = new Set(Array.from({ length: o.drop }, (_, i) => eligible[i * step]!));
    return out.filter((x) => !dropped.has(x));
  }
  return out;
}

export function toAdif(records: Rec[], programId = 'worked-all-test-log'): string {
  const field = (k: string, v: string) => `<${k}:${v.length}>${v}`;
  const head = `Synthetic test log, not real contacts.\n${field('ADIF_VER', '3.1.4')}${field('PROGRAMID', programId)}<EOH>\n`;
  return (
    head +
    records
      .map(
        (r) =>
          Object.entries(r)
            .map(([k, v]) => field(k, v as string))
            .join(' ') + ' <EOR>',
      )
      .join('\n') +
    '\n'
  );
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/make-test-log.ts')) {
  const count = Number(arg('count') ?? 1000);
  const out = arg('out');
  const drop = arg('drop');
  const records = makeTestRecords({ count, seed: Number(arg('seed') ?? 1), call: arg('call') ?? 'G4OED', ...(drop ? { drop: Number(drop) } : {}) });
  const text = toAdif(records);
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, text);
    console.log(`Wrote ${records.length} records to ${out}`);
  } else process.stdout.write(text);
}
