import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso } from '../../src/index.js';
import { FIELDS } from '../../src/registry/fields.js';
import type { Contest } from '../../src/index.js';
import { loadFixture, loadRef, q } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core', undefined).contest;
const ref = loadRef([{ name: 'members', version: '1', entries: [{ value: 'G4OED' }] }]);

/** A contest whose `where` mentions every field, so enrichment computes all of them. */
const everything: Contest = {
  ...wae,
  contacts: { ...wae.contacts, where: { all: Object.keys(FIELDS).map((f) => ({ [f]: { present: true } })) } },
};
const all = compileContest(everything, ref);
const v = (eq: Parameters<typeof enrichQso>[1]) => enrichQso(all, eq).values;

describe('enrichQso: worked station fields', () => {
  it('country, continent, zones and WAE-only flag from the country file', () => {
    expect(v(q('IT9ABC', '2027-03-07 14:02', '20m', 'CW'))).toMatchObject({
      country: 'IT9',
      countryName: 'Sicily',
      continent: 'EU',
      cqZone: 15,
      ituZone: 28,
      waeOnly: true,
    });
    expect(v(q('UA9ABC', '2027-03-07 14:02', '20m', 'CW'))).toMatchObject({ country: 'UA9', continent: 'AS' });
    expect(v(q('UA0XYZ', '2027-03-07 14:02', '20m', 'CW'))).toMatchObject({ cqZone: 19, ituZone: 34 });
    expect(v(q('GM3ZET', '2027-03-07 14:02', '20m', 'CW'))).toMatchObject({ country: 'GM/s', waeOnly: true });
    expect(v(q('ZZ9ZZ', '2027-03-07 14:02', '20m', 'CW')).country).toBeUndefined();
  });
  it('dxcc is undefined when the file has no number (always for CQ/WAE-only entities)', () => {
    expect(v(q('IT9ABC', '2027-03-07 14:02', '20m', 'CW')).dxcc).toBeUndefined();
  });
  it('WPX prefix and prefix initial', () => {
    expect(v(q('PA0ABC', '2027-03-07 14:02', '20m', 'CW'))).toMatchObject({ prefix: 'PA0', prefixInitial: 'P' });
    expect(v(q('2E0ABC', '2027-03-07 14:02', '20m', 'CW'))).toMatchObject({ prefix: '2E0', prefixInitial: '2' });
    expect(v(q('F/M1DST/P', '2027-03-07 14:02', '20m', 'CW'))).toMatchObject({ prefix: 'F0', baseCall: 'M1DST', isPortable: true, isMobile: false });
  });
  it('membership', () => {
    expect(v(q('G4OED', '2027-03-07 14:02', '2m', 'FM')).isMember).toBe(true);
    expect(v(q('DL1ABC', '2027-03-07 14:02', '2m', 'FM')).isMember).toBe(false);
  });
});

describe('enrichQso: location, references, radio, own station', () => {
  it('grid parts and distance from both locators', () => {
    const e = enrichQso(all, q('DL1ABC', '2027-03-07 14:02', '20m', 'CW', { grid: 'JO62qm', myGrid: 'IO91' }));
    expect(e.values).toMatchObject({ grid: 'JO62QM', grid2: 'JO', grid4: 'JO62', grid6: 'JO62QM', distanceApprox: false, myGrid: 'IO91' });
    expect(e.values.distanceKm).toBeGreaterThan(940);
    expect(e.values.distanceKm).toBeLessThan(990);
    expect(Number.isInteger(e.values.distanceKm)).toBe(true);
    expect(e.approximations).toEqual([]);
  });
  it('distance falls back to country centres and is flagged', () => {
    const e = enrichQso(all, q('DL1ABC', '2027-03-07 14:02', '20m', 'CW'));
    expect(e.values.distanceApprox).toBe(true);
    expect(e.values.distanceKm).toBeGreaterThan(500);
    expect(e.approximations).toContain('distance');
  });
  it('extended ADIF fields, band and mode', () => {
    expect(v(q('DL1ABC', '2027-03-07 14:02', '70cm', 'FM', { propMode: 'sat', satName: 'ao-91', potaRef: 'de-0001', txPwr: '5' }))).toMatchObject({
      propMode: 'SAT',
      satName: 'AO-91',
      potaRef: 'DE-0001',
      txPower: 5,
      band: '70cm',
      mode: 'FM',
    });
  });
  it('own station fields', () => {
    expect(v(q('DL1ABC', '2027-03-07 14:02', '20m', 'CW', { operator: 'G0TST' }, 'G0TST'))).toMatchObject({
      stationCall: 'G0TST',
      stationSource: 'station_callsign',
    });
  });
});

describe('enrichQso: UTC time fields', () => {
  it('derives date parts, weekday, ISO week and nth weekday', () => {
    // 7 March 2027 is a Sunday in ISO week 9, the first Sunday of the month.
    expect(v(q('DL1ABC', '2027-03-07 14:02:30', '20m', 'CW'))).toMatchObject({
      date: '2027-03-07',
      month: 3,
      day: 7,
      weekday: 'SUN',
      hour: 14,
      minute: 2,
      weekOfYear: 9,
      nthWeekdayOfMonth: 1,
    });
    expect(v(q('DL1ABC', '2027-01-01 00:00', '20m', 'CW'))).toMatchObject({ weekday: 'FRI', weekOfYear: 53 });
  });

  it('023: counts days back from the end of the month (1 on the last day), in leap years too', () => {
    const back = (t: string) => v(q('DL1ABC', t, '20m', 'CW')).dayFromMonthEnd;
    expect(back('2026-02-28 12:00')).toBe(1);
    expect(back('2028-02-28 12:00')).toBe(2);
    expect(back('2028-02-29 00:00')).toBe(1);
    expect(back('2026-12-31 23:59')).toBe(1);
    expect(back('2026-12-01 00:00')).toBe(31);
    expect(back('2026-04-30 06:00')).toBe(1);
  });
});

describe('enrichQso is lazy (computes only what the contest needs)', () => {
  it('the WAE contest never computes distance or WPX prefix', () => {
    const cc = compileContest(wae, ref);
    const e = enrichQso(cc, q('DL1ABC', '2027-03-07 14:02', '20m', 'CW', { grid: 'JO62' }));
    expect(Object.keys(e.values)).not.toContain('distanceKm');
    expect(Object.keys(e.values)).not.toContain('prefix');
    expect(e.values.country).toBe('DL');
  });
});

describe("enrichQso: the entrant's own references and reference lists (016)", () => {
  it('reads MY_POTA_REF, MY_SOTA_REF and MY_WWFF_REF as myPotaRef, mySotaRef and myWwffRef', () => {
    const e = v(q('G4AND', '2027-03-07 14:02', '40m', 'SSB', { myPotaRef: 'gb-0010', mySotaRef: 'G/SP-004', myWwffRef: 'GFF-0010' }));
    expect(e).toMatchObject({ myPotaRef: 'GB-0010', mySotaRef: 'G/SP-004', myWwffRef: 'GFF-0010' });
    expect(v(q('G4AND', '2027-03-07 14:02', '40m', 'SSB')).myPotaRef).toBeUndefined();
  });
  it('the six reference fields give the first item of a comma-separated list, trimmed', () => {
    const e = v(
      q('G4AND', '2027-03-07 14:02', '40m', 'SSB', {
        potaRef: 'GB-0001, GB-0002',
        sotaRef: 'G/LD-001',
        wwffRef: ',',
        myPotaRef: ' GB-0010 ,GB-0011',
        mySotaRef: 'G/SP-004,',
        myWwffRef: 'GFF-0010',
      }),
    );
    expect(e).toMatchObject({ potaRef: 'GB-0001', sotaRef: 'G/LD-001', myPotaRef: 'GB-0010', mySotaRef: 'G/SP-004', myWwffRef: 'GFF-0010' });
    expect(e.wwffRef).toBeUndefined();
  });
  it('the own references are listed in group "own"', () => {
    for (const f of ['myPotaRef', 'mySotaRef', 'myWwffRef']) expect(FIELDS[f]?.group, f).toBe('own');
  });
});
