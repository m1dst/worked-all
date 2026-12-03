/**
 * 014 T015 (AC2, FR-004): the WAE 2025 runner. Without its private folder it reports "not available
 * here". With one, every difference must be attributed, and the comparison goes into that folder only.
 * The data here is synthetic, in a temporary folder, never under data/private.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { compare, parsePublished, runWae2025, UNAVAILABLE } from './wae-2025.js';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), 'wae2025-'));
  dirs.push(d);
  return d;
};
const SCORED = () =>
  new Map([
    ['G0TST', 30],
    ['M0KYB', 41],
    ['G4AND', 12],
  ]);

describe('AC2: the WAE 2025 runner', () => {
  it('without the data: "not available here", nothing written', () => {
    const d = temp();
    const r = runWae2025(d, () => {
      throw new Error('must not score');
    });
    expect(r).toEqual({ outcome: 'unavailable', detail: UNAVAILABLE, rows: [] });
    expect(existsSync(join(d, 'comparison.md'))).toBe(false);
  });

  it('parses the published table', () => {
    expect([...parsePublished('Callsign,Total\nG0TST, 30\nm0kyb,40\n\n')]).toEqual([
      ['G0TST', 30],
      ['M0KYB', 40],
    ]);
  });

  it('an unattributed difference fails; the comparison is written into the data folder only', () => {
    const d = temp();
    writeFileSync(join(d, 'published.csv'), 'callsign,total\nG0TST,30\nM0KYB,40\nG4AND,12\n');
    const r = runWae2025(d, SCORED);
    expect(r.outcome).toBe('failed');
    expect(r.rows).toEqual([{ callsign: 'M0KYB', published: 40, scored: 41, difference: 1, label: null, note: '' }]);
    expect(readFileSync(join(d, 'comparison.md'), 'utf8')).toMatch(/\| M0KYB \| 40 \| 41 \| 1 \| \*\*not attributed\*\*/);
  });

  it('attributed differences pass; an unknown label counts as unattributed', () => {
    const d = temp();
    writeFileSync(join(d, 'published.csv'), 'callsign,total\nG0TST,30\nM0KYB,40\nG4AND,12\n');
    writeFileSync(join(d, 'attributions.json'), JSON.stringify({ M0KYB: { label: 'country-file', note: 'one contact now counts as Kosovo' } }));
    expect(runWae2025(d, SCORED).outcome).toBe('passed');
    writeFileSync(join(d, 'attributions.json'), JSON.stringify({ M0KYB: { label: 'because' } }));
    expect(runWae2025(d, SCORED).outcome).toBe('failed');
  });

  it('an entrant on only one side is a difference', () => {
    expect(compare(new Map([['G0TST', 5]]), new Map([['G4AND', 2]]), {}).map((r) => [r.callsign, r.published, r.scored])).toEqual([
      ['G0TST', 5, null],
      ['G4AND', null, 2],
    ]);
  });
});
