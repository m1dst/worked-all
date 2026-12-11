/** 026 T004 (research R1): enrichFields derives fields a contest's own rules don't need. */
import { describe, expect, it } from 'vitest';
import { compileContest, enrichFields, enrichQso } from '../../src/index.js';
import { loadFixture, loadRef, q } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core', undefined).contest;
const ref = loadRef([{ name: 'members', version: '1', entries: [{ value: 'G4OED' }] }]);
const cc = compileContest(wae, ref);

const EXTRA = ['cqZone', 'iota', 'txPower', 'isMember', 'distanceKm', 'distanceApprox', 'countryName', 'grid4'] as const;

describe('enrichFields', () => {
  it('the test contest does not already need the extra fields', () => {
    for (const f of ['iota', 'txPower', 'isMember', 'distanceKm']) expect(cc.needs).not.toContain(f);
  });

  it('derives the named fields', () => {
    const eq = q('IT9ABC', '2027-03-07 14:02', '20m', 'CW', { grid: 'JM77', myGrid: 'IO91', iota: 'EU-025', txPwr: '100' });
    const e = enrichFields(cc, eq, EXTRA);
    expect(e.values).toMatchObject({ cqZone: 15, iota: 'EU-025', txPower: 100, isMember: false, distanceApprox: false, countryName: 'Sicily', grid4: 'JM77' });
    expect(e.values.distanceKm).toBeGreaterThan(1900);
    expect(e.values.distanceKm).toBeLessThan(2100);
    expect(e.approximations).toEqual([]);
  });

  it('marks a distance from country centres as approximate', () => {
    const e = enrichFields(cc, q('IT9ABC', '2027-03-07 14:02', '20m', 'CW'), ['distanceKm', 'distanceApprox']);
    expect(e.values.distanceApprox).toBe(true);
    expect(e.approximations).toContain('distance');
  });

  it('knows club members from the members list', () => {
    expect(enrichFields(cc, q('G4OED', '2027-03-07 14:02', '20m', 'CW'), ['isMember']).values.isMember).toBe(true);
  });

  it("gives the same values as enrichQso for the contest's own fields, and leaves enrichQso unchanged", () => {
    const eq = q('IT9ABC', '2027-03-07 14:02', '20m', 'CW', { iota: 'EU-025' });
    const plain = enrichQso(cc, eq);
    const more = enrichFields(cc, eq, EXTRA);
    for (const f of cc.needs) expect(more.values[f]).toEqual(plain.values[f]);
    expect(Object.keys(plain.values)).not.toContain('iota');
    expect(enrichQso(cc, eq)).toEqual(plain);
  });
});
