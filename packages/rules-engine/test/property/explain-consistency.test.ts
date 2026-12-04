/** Engine-api invariant 4: an explanation says "counted" exactly when the QSO's candidate is the winner. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, explainQso, isBonusKey, mapQso, winnerKey, winnersOf } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';
import { ACTIVATION, compiled } from '../helpers/parks-peaks.js';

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

/** 016 T017: the same with eachValue: "counted" follows the ordinary credit, never a bonus credit. */
describe('explain consistency with eachValue', () => {
  const c = compiled(ACTIVATION);
  const arb016 = fc
    .record({
      call: fc.constantFrom('G4AND', 'M0KYB', 'DL1ABC'),
      day: fc.integer({ min: 0, max: 20 }),
      potaRef: fc.constantFrom(undefined, 'GB-0001', 'GB-0002'),
      myPotaRef: fc.constantFrom(undefined, 'GB-0010', 'GB-0011'),
    })
    .map(({ call, day, potaRef, myPotaRef }) =>
      q(
        call,
        `2028-05-${String(day + 1).padStart(2, '0')} 12:00`,
        '40m',
        'SSB',
        Object.fromEntries(Object.entries({ potaRef, myPotaRef }).filter(([, v]) => v !== undefined)),
      ),
    );
  it('counted ⇔ ordinary winner, for every QSO (500 runs)', () => {
    fc.assert(
      fc.property(fc.array(arb016, { maxLength: 40 }), (raw) => {
        const qsos = [...new Map(raw.map((x) => [x.fingerprint, x])).values()];
        const winners = winnersOf(qsos.flatMap((eq) => mapQso(c, enrichQso(c, eq), me)));
        for (const eq of qsos) {
          const enriched = enrichQso(c, eq);
          const candidate = mapQso(c, enriched, me).find((x) => !isBonusKey(x.key));
          const isWinner = candidate !== undefined && winners.get(winnerKey(candidate))?.fingerprint === eq.fingerprint;
          expect(explainQso(c, enriched, me, winners)[0]!.outcome === 'counted').toBe(isWinner);
        }
      }),
      { numRuns: 500 },
    );
  });
});
