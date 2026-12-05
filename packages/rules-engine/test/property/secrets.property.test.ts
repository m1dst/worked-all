/**
 * 023 T027 (ADR-0024, constitution IV): with secret rules merged in, incremental scoring still equals
 * a full rebuild for any partition and order of uploads, and merging and compiling are deterministic.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, mapQso, reduceBoard, winnersOf, withSecrets } from '../../src/index.js';
import type { CandidateCredit, EngineQso, Predicate, SecretScope } from '../../src/index.js';
import { entrant, loadRef, q } from '../helpers/fixtures.js';
import { SALT_JAN, secretContest } from '../helpers/secrets.js';

const ref = loadRef();
const me = entrant('G0TST');
const calls = ['K1ABC', 'QZ1X', 'G4ABC/P', 'DL1ABC', 'W1AW', 'VK2XX'];
const bands = ['40m', '20m', '6m'];
const modes = ['CW', 'SSB', 'FT8'];

/** A random time-only secret rule for January. */
const arbRule = fc
  .record({
    kind: fc.constantFrom('hour', 'minute', 'day', 'weekday'),
    n: fc.integer({ min: 0, max: 59 }),
    times: fc.constantFrom(2, 3),
  })
  .map(({ kind, n, times }) => {
    const when: Predicate =
      kind === 'hour'
        ? { hour: { eq: n % 24 } }
        : kind === 'minute'
          ? { minute: { mod: [7, n % 7] } }
          : kind === 'day'
            ? { day: { eq: (n % 28) + 1 } }
            : { weekday: { eq: ['MON', 'FRI', 'SAT'][n % 3]! } };
    return { when, times, label: `${kind} ${n}`, description: `${kind} ${n}` };
  });
const arbScope = fc.array(arbRule, { minLength: 1, maxLength: 4 }).map((rules): SecretScope => ({ scope: 'jan', salt: SALT_JAN, rules }));

const arbQso = fc
  .record({
    call: fc.constantFrom(...calls),
    day: fc.integer({ min: 0, max: 30 }),
    minute: fc.integer({ min: 0, max: 1439 }),
    band: fc.constantFrom(...bands),
    mode: fc.constantFrom(...modes),
  })
  .map(({ call, day, minute, band, mode }) => {
    const t = new Date(Date.UTC(2027, 0, 1) + day * 86_400_000 + minute * 60_000);
    return q(call, `${t.toISOString().slice(0, 10)} ${t.toISOString().slice(11, 16)}`, band, mode);
  });
const uniqueQsos = fc.array(arbQso, { maxLength: 40 }).map((xs) => [...new Map(xs.map((x) => [x.fingerprint, x])).values()]);

describe('secret bonuses keep scoring deterministic', () => {
  it('incremental equals a full rebuild, for any rules, partition and order (300 runs)', () => {
    fc.assert(
      fc.property(arbScope, uniqueQsos, fc.array(fc.nat(), { maxLength: 40 }), fc.integer({ min: 1, max: 5 }), (scope, qsos, seeds, parts) => {
        const cc = compileContest(withSecrets(secretContest(), [scope]), ref);
        const map = (xs: EngineQso[]) => xs.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), me));
        const full = reduceBoard(cc, 'jan', winnersOf(map(qsos)).values(), me);
        const uploads: EngineQso[][] = Array.from({ length: parts }, () => []);
        qsos.forEach((eq, i) => uploads[(seeds[i] ?? i) % parts]!.push(eq));
        let stored: CandidateCredit[] = [];
        for (const upload of uploads.reverse()) stored = [...map(upload), ...stored];
        expect(reduceBoard(cc, 'jan', winnersOf(stored).values(), me)).toEqual(full);
      }),
      { numRuns: 300 },
    );
  });

  it('merging and compiling give the same credits every time', () => {
    fc.assert(
      fc.property(arbScope, uniqueQsos, (scope, qsos) => {
        const run = () => {
          const cc = compileContest(withSecrets(secretContest(), [structuredClone(scope)]), ref);
          return qsos.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), me));
        };
        expect(run()).toEqual(run());
      }),
      { numRuns: 100 },
    );
  });
});
