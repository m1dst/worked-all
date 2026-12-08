/** Engine-api invariant 6: mapQso never throws for any QSO radio-kit accepts. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { normalizeQso, qsoFingerprint } from '@sdarc/radio-kit/ham';
import { compileContest, enrichQso, evaluateQso, mapQso } from '../../src/index.js';
import type { EngineQso } from '../../src/index.js';
import { FIELDS } from '../../src/registry/fields.js';
import { entrant, loadFixture, loadRef } from '../helpers/fixtures.js';
import { ACTIVATION, compiled } from '../helpers/parks-peaks.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef([{ name: 'members', version: '1', entries: [] }]);
const everything = compileContest({ ...wae, contacts: { ...wae.contacts, where: { any: Object.keys(FIELDS).map((f) => ({ [f]: { present: true } })) } } }, ref);
const plain = compileContest(wae, ref);
const me = entrant('G0TST');
const activation = compiled(ACTIVATION);

const arb = fc
  .record({
    call: fc.constantFrom('DL1ABC', 'ZZ9ZZ', 'MM0X/MM', 'G4ABC/AM', 'F/M1DST/P', 'RAEM', 'K1ABC/4', 'GB2RS', 'VE3ABC'),
    date: fc.integer({ min: 1990, max: 2100 }).map((y) => `${y}0228`),
    time: fc.constantFrom('0000', '235959', '1200'),
    mode: fc.constantFrom('CW', 'MFSK', 'X1', 'DIGITALVOICE', 'FT8'),
    submode: fc.option(fc.constantFrom('FT4', 'DMR', 'USB'), { nil: undefined }),
    band: fc.constantFrom('20m', '13cm', '2190m', 'nonsense'),
    freq: fc.option(fc.constantFrom('14.074', '0.137', '99999'), { nil: undefined }),
    grid: fc.option(fc.constantFrom('IO91', 'RR99XX', 'ZZ00', 'JO62qm55', ''), { nil: undefined }),
    myGrid: fc.option(fc.constantFrom('IO91', 'bad'), { nil: undefined }),
    propMode: fc.option(fc.constantFrom('SAT', 'RPT', 'x'), { nil: undefined }),
    txPwr: fc.option(fc.constantFrom('100', 'QRP', '0.5W'), { nil: undefined }),
    potaRef: fc.option(fc.constantFrom('GB-0001', 'gb-0001, GB-0002', ',', ' , x'), { nil: undefined }),
    myPotaRef: fc.option(fc.constantFrom('GB-0010', ',GB-0011', 'x'.repeat(32)), { nil: undefined }),
    mySotaRef: fc.option(fc.constantFrom('G/SP-004', ''), { nil: undefined }),
  })
  .chain((input) => {
    const n = normalizeQso(input);
    return n.ok
      ? fc.constant<EngineQso>({ qso: n.qso, stationCall: 'G0TST', stationSource: 'assumed', fingerprint: qsoFingerprint(n.qso, 'G0TST') })
      : fc.constant(null);
  });

describe('totality', () => {
  it('mapQso, enrichQso and evaluateQso never throw', () => {
    fc.assert(
      fc.property(arb, (eq) => {
        if (eq === null) return;
        for (const cc of [plain, everything, activation]) {
          const e = enrichQso(cc, eq);
          expect(() => mapQso(cc, e, me)).not.toThrow();
          expect(evaluateQso(cc, e, me)).toHaveLength(cc.boards.length);
        }
      }),
      { numRuns: 500 },
    );
  });
});
