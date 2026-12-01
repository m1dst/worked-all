import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso } from '../../src/index.js';
import { DEFAULT_DIMENSIONS, classify } from '../../src/registry/dimensions.js';
import type { Contest } from '../../src/index.js';
import { loadFixture, loadRef, q } from '../helpers/fixtures.js';

const modeGroup = DEFAULT_DIMENSIONS.modeGroup!;
const bandGroup = DEFAULT_DIMENSIONS.bandGroup!;

describe('default dimensions (research R5, decision D10)', () => {
  it('modeGroup: digital voice is Voice; CW is CW; everything else is Data', () => {
    for (const m of ['SSB', 'USB', 'LSB', 'AM', 'FM', 'DIGITALVOICE', 'DMR', 'DSTAR', 'C4FM', 'FREEDV', 'M17']) expect(classify(modeGroup, m), m).toBe('VOICE');
    expect(classify(modeGroup, 'CW')).toBe('CW');
    for (const m of ['FT8', 'FT4', 'RTTY', 'PSK31', 'JS8', 'OLIVIA']) expect(classify(modeGroup, m), m).toBe('DATA');
  });
  it('bandGroup: ITU-style ranges', () => {
    expect(['2190m', '630m', '560m', '160m'].map((b) => classify(bandGroup, b))).toEqual(['LF/MF', 'LF/MF', 'LF/MF', 'LF/MF']);
    expect(['80m', '60m', '40m', '30m', '20m', '17m', '15m', '12m', '10m'].every((b) => classify(bandGroup, b) === 'HF')).toBe(true);
    expect(['8m', '6m', '5m', '4m', '2m', '1.25m'].every((b) => classify(bandGroup, b) === 'VHF')).toBe(true);
    expect(['70cm', '33cm', '23cm'].every((b) => classify(bandGroup, b) === 'UHF')).toBe(true);
    expect(classify(bandGroup, '13cm')).toBe('SHF');
  });
  it('a document can override a default (Members 2022 grouping)', () => {
    const base = loadFixture('wae-core').contest;
    const doc: Contest = {
      ...base,
      dimensions: { bandGroup: { of: 'band', map: { VHF: ['6m', '4m', '2m'], UHF: ['70cm'], SHF: ['23cm', '13cm'] }, else: 'HF' } },
      countOncePer: ['entity', 'bandGroup'],
    };
    const cc = compileContest(doc, loadRef());
    expect(enrichQso(cc, q('DL1ABC', '2027-03-07 14:02', '160m', 'CW')).values.bandGroup).toBe('HF');
    expect(enrichQso(cc, q('DL1ABC', '2027-03-07 14:02', '23cm', 'CW')).values.bandGroup).toBe('SHF');
  });
});
