/**
 * Engine-api invariants 1–3 (SC-002): incremental scoring equals a full rebuild for any partition
 * and any ordering of the QSOs, and scoring is pure.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, mapQso, reduceBoard, winnersOf } from '../../src/index.js';
import type { CandidateCredit, EngineQso } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';
import { ACTIVATION, compiled } from '../helpers/parks-peaks.js';

const cc = compileContest(loadFixture('wae-core').contest, loadRef());
const me = entrant('G0TST');

const calls = ['DL1ABC', 'DK2XY', 'IT9ABC', 'GM3ZET', 'F5VKT', 'PA0ABC', 'UA9ABC', 'ZZ9ZZ', 'OE1ABC', 'EA8ABC', 'SP2XYZ'];
const bands = ['160m', '80m', '40m', '20m', '6m', '2m'];
const modes = ['CW', 'SSB', 'FT8', 'DMR', 'FM'];
const arbQso = fc
  .record({
    call: fc.constantFrom(...calls),
    day: fc.integer({ min: 0, max: 400 }),
    minute: fc.integer({ min: 0, max: 3 }),
    band: fc.constantFrom(...bands),
    mode: fc.constantFrom(...modes),
  })
  .map(({ call, day, minute, band, mode }) => {
    const t = new Date(Date.UTC(2026, 11, 1) + day * 86_400_000 + minute * 60_000);
    return q(call, `${t.toISOString().slice(0, 10)} ${t.toISOString().slice(11, 16)}`, band, mode);
  });

/** Distinct fingerprints only: the same QSO uploaded twice is the same row in storage. */
const uniqueQsos = fc.array(arbQso, { minLength: 0, maxLength: 60 }).map((xs) => [...new Map(xs.map((x) => [x.fingerprint, x])).values()]);

function score(qsos: EngineQso[]) {
  return reduceBoard(cc, 'overall', winnersOf(qsos.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), me))).values(), me);
}

describe('incremental scoring equals a full rebuild', () => {
  it('for any partition and ordering of uploads (1,000 runs)', () => {
    fc.assert(
      fc.property(uniqueQsos, fc.array(fc.nat(), { maxLength: 60 }), fc.integer({ min: 1, max: 6 }), (qsos, seeds, parts) => {
        const full = score(qsos);
        // Partition into `parts` uploads; map each upload separately, merge candidates as storage would.
        const uploads: EngineQso[][] = Array.from({ length: parts }, () => []);
        qsos.forEach((eq, i) => uploads[(seeds[i] ?? i) % parts]!.push(eq));
        let stored: CandidateCredit[] = [];
        for (const upload of uploads.reverse()) stored = [...mapQsoAll(upload), ...stored];
        const incremental = reduceBoard(cc, 'overall', winnersOf(stored).values(), me);
        expect(incremental).toEqual(full);
      }),
      { numRuns: 1000 },
    );
  });
  it('is pure: the same input gives deep-equal output', () => {
    fc.assert(
      fc.property(uniqueQsos, (qsos) => {
        expect(score(qsos)).toEqual(score(qsos));
      }),
      { numRuns: 200 },
    );
  });
});

function mapQsoAll(qsos: EngineQso[]): CandidateCredit[] {
  return qsos.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), me));
}

/** 011 T007, T014: the same invariant for per-segment rules and for Callsign Bingo. */
describe('incremental scoring equals a full rebuild: per-segment rules and Bingo', () => {
  const core = loadFixture('wae-core').contest;
  const segmented = compileContest(
    {
      ...core,
      period: {
        start: '2026-12-01T00:00:00Z',
        end: '2028-01-10T00:00:00Z',
        uploadsCloseAt: '2028-01-15T00:00:00Z',
        segments: [
          {
            id: 'a',
            title: 'A',
            start: '2026-12-01T00:00:00Z',
            end: '2027-04-01T00:00:00Z',
            rules: { entity: { of: 'continent', label: 'continent' }, countOncePer: ['entity'] },
          },
          {
            id: 'b',
            title: 'B',
            start: '2027-04-01T00:00:00Z',
            end: '2027-09-01T00:00:00Z',
            rules: { countOncePer: ['entity', 'band'], points: { value: 2 } },
          },
          { id: 'c', title: 'C', start: '2027-09-01T00:00:00Z', end: '2028-01-10T00:00:00Z' },
        ],
      },
      leaderboards: [
        { id: 'year', title: 'Year', aggregate: { kind: 'segments', combine: 'sum' } },
        { id: 'b', title: 'B', segment: 'b' },
      ],
      awards: [],
    },
    loadRef(),
  );
  const bingo = compileContest(
    {
      ...core,
      period: { start: '2026-12-01T00:00:00Z', end: '2028-01-10T00:00:00Z', uploadsCloseAt: '2028-01-15T00:00:00Z' },
      entity: { of: 'country', label: 'country', validSet: { countryFile: { continent: 'EU' } } },
      countOncePer: ['entity'],
      aggregate: { kind: 'bingo' },
      leaderboards: [{ id: 'overall', title: 'Overall' }],
      awards: [],
      bingo: { size: 3, freeCentre: true, diagonals: true, points: { square: 1, line: 5, fullHouse: 25 } },
    },
    loadRef(),
  );
  const carded = entrant('G0TST', { card: ['DL', 'GM', 'IT9', 'F', 'FREE', 'PA', 'OE', 'SP', 'UA'] });

  for (const [name, c, board, who] of [
    ['per-segment year', segmented, 'year', me],
    ['per-segment board', segmented, 'b', me],
    ['bingo', bingo, 'overall', carded],
  ] as const)
    it(`${name}: for any partition and ordering (500 runs)`, () => {
      const map = (qs: EngineQso[]) => qs.flatMap((eq) => mapQso(c, enrichQso(c, eq), who));
      fc.assert(
        fc.property(uniqueQsos, fc.array(fc.nat(), { maxLength: 60 }), fc.integer({ min: 1, max: 6 }), (qsos, seeds, parts) => {
          const full = reduceBoard(c, board, winnersOf(map(qsos)).values(), who);
          const uploads: EngineQso[][] = Array.from({ length: parts }, () => []);
          qsos.forEach((eq, i) => uploads[(seeds[i] ?? i) % parts]!.push(eq));
          let stored: CandidateCredit[] = [];
          for (const upload of uploads.reverse()) stored = [...map(upload), ...stored];
          expect(reduceBoard(c, board, winnersOf(stored).values(), who)).toEqual(full);
        }),
        { numRuns: 500 },
      );
    });
});

/** 016 T014: the same invariant with bonus credits (eachValue), which merge like any other. */
describe('incremental scoring equals a full rebuild: eachValue bonus credits', () => {
  const c = compiled(ACTIVATION);
  const refs = [undefined, 'GB-0001', 'GB-0002', 'GB-0001,GB-0003'];
  const own = [undefined, 'GB-0010', 'GB-0011', 'G/SP-004'];
  const arb = fc
    .record({
      call: fc.constantFrom('G4AND', 'M0KYB', 'GM3ZET', 'DL1ABC', 'G4XYZ'),
      day: fc.integer({ min: 0, max: 30 }),
      minute: fc.integer({ min: 0, max: 3 }),
      band: fc.constantFrom('40m', '20m', '2m'),
      potaRef: fc.constantFrom(...refs),
      sotaRef: fc.constantFrom(undefined, 'G/LD-001'),
      myPotaRef: fc.constantFrom(...own),
      mySotaRef: fc.constantFrom(undefined, 'G/SP-004', 'G/SP-005'),
    })
    .map(({ call, day, minute, band, potaRef, sotaRef, myPotaRef, mySotaRef }) => {
      const t = new Date(Date.UTC(2028, 4, 1) + day * 86_400_000 + minute * 60_000);
      const extra = Object.fromEntries(Object.entries({ potaRef, sotaRef, myPotaRef, mySotaRef }).filter(([, v]) => v !== undefined));
      return q(call, `${t.toISOString().slice(0, 10)} ${t.toISOString().slice(11, 16)}`, band, 'SSB', extra);
    });
  const unique = fc.array(arb, { maxLength: 60 }).map((xs) => [...new Map(xs.map((x) => [x.fingerprint, x])).values()]);
  const map = (qs: EngineQso[]) => qs.flatMap((eq) => mapQso(c, enrichQso(c, eq), me));

  it('for any partition and ordering (1,000 runs)', () => {
    fc.assert(
      fc.property(unique, fc.array(fc.nat(), { maxLength: 60 }), fc.integer({ min: 1, max: 6 }), (qsos, seeds, parts) => {
        const full = reduceBoard(c, 'overall', winnersOf(map(qsos)).values(), me);
        const uploads: EngineQso[][] = Array.from({ length: parts }, () => []);
        qsos.forEach((eq, i) => uploads[(seeds[i] ?? i) % parts]!.push(eq));
        let stored: CandidateCredit[] = [];
        for (const upload of uploads.reverse()) stored = [...map(upload), ...stored];
        expect(reduceBoard(c, 'overall', winnersOf(stored).values(), me)).toEqual(full);
      }),
      { numRuns: 1000 },
    );
  });
});
