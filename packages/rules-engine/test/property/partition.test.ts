/**
 * Engine-api invariants 1–3 (SC-002): incremental scoring equals a full rebuild for any partition
 * and any ordering of the QSOs, and scoring is pure.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, mapQso, reduceBoard, winnersOf } from '../../src/index.js';
import type { CandidateCredit, EngineQso } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';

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
