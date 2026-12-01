/**
 * Real-data replay: about 41,000 QSOs from 21 SDARC members' 2026 logs (the Scrabble 2026 export),
 * scored by the engine against four presets re-dated to 2026, and compared with an independent
 * oracle built from the Scrabble system's own per-QSO resolution (scripts/real-data/import-scrabble.ts).
 *
 * Where Worked All deliberately differs from the Scrabble system, the oracle is adjusted for exactly
 * those QSOs, and each adjustment is counted and reported:
 *   1. callsigns radio-kit rejects don't count (special-event calls among them: see the report);
 *   2. cty.dat's exact-call entries (`=CALL`) decide the country (D9), which the Scrabble system ignored;
 *   3. /MM and /AM stations are in no country, and location designators (EA8/…, …/3) decide it;
 *   4. the current cty.dat, not the older one the Scrabble system used (D11): Komi and Perm
 *      (R8X/R9X, R8F/R9F/R9G) are now European Russia, and a few old exact-call entries are gone;
 *   5. Prefixes 2019 counts the 33 initials of its valid set (A–Z without Q, 2–9; contract
 *      rules-document.md), so 1A (Sovereign Military Order of Malta) earns nothing.
 * After that, totals must match exactly. Anything else is a real discrepancy and fails.
 *
 * The data is private and never committed. The test is skipped unless both exist locally:
 *   data/private/scrabble-2026/   (npm run real-data:import -- "<csv>")
 *   .cache/cty.dat                (the real AD1C country file)
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { lookup, type LookupResult } from '@sdarc/radio-kit/dxcc';
import { normalizeQso, qsoFingerprint, resolveStation } from '@sdarc/radio-kit/ham';
import type { Contest, EngineQso, ListSnapshot } from '../../src/index.js';
import { REPO } from '../helpers/fixtures.js';
import { entrant, refFrom, scoreFixture, type Fixture } from '../helpers/pipeline.js';

const DIR = new URL('data/private/scrabble-2026/', REPO);
const CTY = new URL('.cache/cty.dat', REPO);
const available = existsSync(new URL('oracle.json', DIR)) && existsSync(CTY);

interface Oracle {
  calls: Record<string, { country: string; primaryPrefix: string; continent: string }>;
  qsos: Array<{ w: string; c: string; b: string; m: string; d: string; p?: string; g?: string; k?: string }>;
}

const read = (name: string) => readFileSync(new URL(name, DIR), 'utf8');
const preset = (id: string): Contest => ({
  ...(JSON.parse(readFileSync(new URL(`contests/presets/${id}.json`, REPO), 'utf8')) as Contest),
  period: { start: '2026-01-01T00:00:00Z', end: '2027-01-01T00:00:00Z', uploadsCloseAt: '2027-01-05T00:00:00Z' },
});

describe.skipIf(!available)('real data: SDARC Scrabble 2026 logs', () => {
  if (!available) return;
  const oracle = JSON.parse(read('oracle.json')) as Oracle;
  const ref = refFrom(readFileSync(CTY, 'utf8'), [JSON.parse(read('lists/members.json')) as ListSnapshot], 'cty.dat');
  const entrants = (JSON.parse(read('entrants.json')) as Array<{ callsign: string; lists: string[]; declarations: Record<string, string> }>).map((e) => entrant(e.callsign, e));

  // Upload as the website will: records radio-kit rejects are counted, not fatal.
  const rejected: Record<string, number> = {};
  const logs = new Map<string, EngineQso[]>();
  for (const e of entrants) {
    const file = new URL(`log-${e.callsign}.adi`, DIR);
    const out: EngineQso[] = [];
    for (const r of existsSync(file) ? parseAdif(readFileSync(file, 'utf8')).records : []) {
      const n = normalizeQso(recordToQsoInput(r, { extended: true }));
      if (!n.ok) {
        rejected[n.reason] = (rejected[n.reason] ?? 0) + 1;
        continue;
      }
      const s = resolveStation(n.qso, { callsign: e.callsign, aliases: [] });
      if (!s.ok) throw new Error(`station mismatch in ${e.callsign}'s log`);
      out.push({ qso: n.qso, stationCall: s.stationCallsign, stationSource: s.source, fingerprint: qsoFingerprint(n.qso, s.stationBase) });
    }
    logs.set(e.entrantId, out);
  }

  // How Worked All resolves each worked callsign, and why it differs from the Scrabble system.
  type Why = 'rejected-callsign' | 'cty-exact-call' | 'mobile-mm-am' | 'location-designator' | 'cty-regional-prefix' | 'cty-version' | 'unexplained';
  /** Reviewed by hand: the Scrabble system's older country file had exact-call entries for these; today's has none. */
  const OLDER_CTY_EXACT_CALLS = new Set(['GB8VJ', 'G4XLO', 'M3IFK', 'GB2TNL', 'KO4VZM', 'K3WJV', 'KP4QVQ', 'AT44I']);
  const kitRejects = (call: string) => !normalizeQso({ call, date: '20260101', time: '1200', band: '20m', mode: 'CW' }).ok;
  const resolved = new Map<string, { pp: string | null; continent: string | null; why?: Why }>();
  for (const [call, s] of Object.entries(oracle.calls)) {
    const got: LookupResult = lookup(ref.countryTable, call);
    const mine = got.kind === 'entity' ? { pp: got.entity.primaryPrefix, continent: got.continent } : { pp: null, continent: null };
    const same = mine.pp === null && !s.primaryPrefix ? true : mine.pp !== null && mine.pp.toUpperCase() === s.primaryPrefix.toUpperCase() && mine.continent === s.continent;
    if (kitRejects(call)) resolved.set(call, { ...mine, why: 'rejected-callsign' });
    else if (same) resolved.set(call, mine);
    else if (got.kind === 'none') resolved.set(call, { ...mine, why: 'mobile-mm-am' });
    else if (got.kind === 'entity' && got.matchedBy === 'exact') resolved.set(call, { ...mine, why: 'cty-exact-call' });
    else if (call.includes('/')) resolved.set(call, { ...mine, why: 'location-designator' });
    else if (got.kind === 'entity' && got.entity.primaryPrefix === 'UA' && s.primaryPrefix === 'UA9' && /^R[A-Z]?[89][FGX]/.test(got.matched)) resolved.set(call, { ...mine, why: 'cty-regional-prefix' });
    else if (OLDER_CTY_EXACT_CALLS.has(call)) resolved.set(call, { ...mine, why: 'cty-version' });
    else resolved.set(call, { pp: s.primaryPrefix, continent: s.continent, why: 'unexplained' });
  }
  const byWhy = (w: Why) => [...resolved].filter(([, r]) => r.why === w).map(([c]) => c);

  /** The oracle's totals per board, with the documented adjustments applied. */
  function adjusted(): Record<string, Record<string, number>> {
    const sets: Record<string, Record<string, Set<string>>> = {};
    const add = (board: string, who: string, key: string) => ((sets[board] ??= {})[who] ??= new Set()).add(key);
    for (const q of oracle.qsos) {
      const r = resolved.get(q.c)!;
      if (r.why === 'rejected-callsign') continue;
      if (r.continent === 'EU' && !q.c.split('/').includes('G8SRC')) add('wae-2027/overall', q.w, `${r.pp}|${q.b}|${q.m}`);
      if (q.g) add('was-2023/overall', q.w, q.g);
      if (q.k) add('wam-2022/overall', q.w, q.k);
      if (q.p && /^[A-PR-Z2-9]$/.test(q.p)) add(`wap-2019/${q.m === 'DATA' ? 'mgm' : 'cw-phone-100w'}`, q.w, q.p);
    }
    return Object.fromEntries(Object.entries(sets).map(([b, byWho]) => [b, Object.fromEntries(Object.entries(byWho).map(([w, s]) => [w, s.size]))]));
  }
  const want = adjusted();

  it('uploads: radio-kit accepts the logs, and the rejections are known', () => {
    const accepted = [...logs.values()].reduce((n, l) => n + l.length, 0);
    console.log(`accepted ${accepted} QSOs; rejected`, rejected);
    expect(accepted).toBeGreaterThan(41_000);
    expect(Object.keys(rejected).sort()).toEqual(['INVALID_CALLSIGN', 'INVALID_MODE']);
  });

  it('country resolution: every difference from the Scrabble system is explained', () => {
    for (const w of ['rejected-callsign', 'cty-exact-call', 'mobile-mm-am', 'location-designator', 'cty-regional-prefix', 'cty-version'] as const) console.log(`${w}: ${byWhy(w).length}`, byWhy(w).join(' '));
    expect(byWhy('unexplained')).toEqual([]);
  });

  const cases: Array<[string, string]> = [
    ['wae-2027', 'overall'],
    ['was-2023', 'overall'],
    ['wam-2022', 'overall'],
    ['wap-2019', 'mgm'],
    ['wap-2019', 'cw-phone-100w'],
  ];
  for (const [id, board] of cases) {
    it(`${id} ${board}: every entrant's total matches the adjusted oracle`, () => {
      const { scores } = scoreFixture({ contest: preset(id), entrants, logs, ref } satisfies Fixture);
      const got = Object.fromEntries(Object.entries(scores[board]!).filter(([, s]) => s.total > 0).map(([e, s]) => [e, s.total]));
      const expected = want[`${id}/${board}`] ?? {};
      console.log(`${id}/${board}:`, JSON.stringify(got));
      expect(got).toEqual(expected);
    });
  }
});
