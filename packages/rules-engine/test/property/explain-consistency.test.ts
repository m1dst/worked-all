/** Engine-api invariant 4: an explanation says "counted" exactly when the QSO's candidate is the winner. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, explainQso, mapQso, winnerKey, winnersOf } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';

const cc = compileContest(loadFixture('wae-core').contest, loadRef());
const me = entrant('G0TST');
const arb = fc
  .record({
    call: fc.constantFrom('DL1ABC', 'DK2XY', 'IT9ABC', 'F5VKT', 'UA9ABC', 'ZZ9ZZ', 'GM3ZET'),
    day: fc.integer({ min: 0, max: 30 }),
    band: fc.constantFrom('20m', '40m', '2m'),
    mode: fc.constantFrom('CW', 'SSB', 'FT8'),
  })
  .map(({ call, day, band, mode }) => q(call, `2027-03-${String(day + 1).padStart(2, '0')} 12:00`, band, mode));

describe('explain consistency', () => {
  it('counted ⇔ winner, for every QSO (500 runs)', () => {
    fc.assert(
      fc.property(fc.array(arb, { maxLength: 40 }), (raw) => {
        const qsos = [...new Map(raw.map((x) => [x.fingerprint, x])).values()];
        const winners = winnersOf(qsos.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), me)));
        for (const eq of qsos) {
          const enriched = enrichQso(cc, eq);
          const candidate = mapQso(cc, enriched, me)[0];
          const isWinner = candidate !== undefined && winners.get(winnerKey(candidate))?.fingerprint === eq.fingerprint;
          expect(explainQso(cc, enriched, me, winners)[0]!.outcome === 'counted').toBe(isWinner);
        }
      }),
      { numRuns: 500 },
    );
  });
});
