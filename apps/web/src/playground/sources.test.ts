/** 010 T014: where a draft can start (FR-001) and the sample logs (FR-005). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../test-api.js';
import { contestDocument, presetText, presets, readDocumentFile, sampleLogs, MAX_DOCUMENT_BYTES } from './sources.js';

afterEach(() => vi.unstubAllGlobals());

describe('presets', () => {
  it('lists every shipped preset by title and year, newest first', () => {
    const list = presets();
    expect(list.length).toBe(27); // 023: scrabble-2026, scrabble-template
    // The twelve 2028 presets (011, 012, 016) come first, then WAE 2027.
    const ids2028 = [
      'alphabet',
      'bingo',
      'fields',
      'kilometre',
      'monthly',
      'net-ladder',
      'parks',
      'parks-peaks',
      'satellites',
      'special-events',
      'summits',
      'zones',
    ].map((x) => `${x}-2028`);
    expect(
      list
        .slice(0, 12)
        .map((p) => p.id)
        .sort(),
    ).toEqual(ids2028);
    expect(list[12]).toMatchObject({ id: 'wae-2027', title: 'Worked All Europe 2027', year: 2027 });
    // 012: each scheme-library preset is listed by its own title and year.
    for (const [id, title] of [
      ['zones-2028', 'Worked All Zones 2028'],
      ['fields-2028', 'Worked All Fields 2028'],
      ['satellites-2028', 'Worked All Satellites 2028'],
      ['special-events-2028', 'GB Special-Event Hunter 2028'],
      ['parks-2028', 'Worked All Parks 2028'],
      ['summits-2028', 'Worked All Summits 2028'],
      ['parks-peaks-2028', 'Worked All Parks & Peaks 2028'],
      ['net-ladder-2028', 'Club Net Ladder 2028'],
      ['kilometre-2028', 'Kilometre Club 2028'],
      ['alphabet-2028', 'Alphabet Soup 2028'],
    ])
      expect(list.find((p) => p.id === id)).toMatchObject({ title, year: 2028 });
    expect(list.map((p) => p.year)).toEqual([...list.map((p) => p.year)].sort((a, b) => b - a));
  });
  it('loads one preset’s text on demand', async () => {
    const text = await presetText('wam-2022');
    expect(JSON.parse(text)).toMatchObject({ id: 'wam-2022' });
    await expect(presetText('nope')).rejects.toThrow(/No preset/);
  });
});

describe('sampleLogs', () => {
  it("returns a fixture's synthetic logs, entrants and lists", async () => {
    const s = await sampleLogs('wae-2027');
    expect(s.logs.map((l) => l.callsign).sort()).toEqual(['DL9XX', 'G0TST', 'G4AND']);
    expect(s.logs.find((l) => l.callsign === 'G4AND')).toMatchObject({ group: 'ANDOVER', name: 'Sample: G4AND' });
    expect(s.lists.map((l) => l.name).sort()).toEqual(['invited', 'members']);
  });
  it('returns nothing for a preset without fixtures', async () => {
    expect(await sampleLogs('no-such')).toEqual({ logs: [], lists: [] });
  });
});

describe('contestDocument', () => {
  it('reads a published contest’s rules', async () => {
    const { calls } = fakeApi({
      'GET /contests/wae-2027/document': () => ({ json: { id: 'wae-2027', title: 'WAE', status: 'open', rules: { id: 'wae-2027' } } }),
    });
    expect(await contestDocument('wae-2027')).toEqual({ id: 'wae-2027', title: 'WAE', status: 'open', rules: { id: 'wae-2027' } });
    expect(calls).toEqual([{ method: 'GET', path: '/contests/wae-2027/document', body: undefined }]);
  });
});

describe('readDocumentFile', () => {
  it('reads a file, refusing one over the engine’s 256 KB limit', async () => {
    expect(await readDocumentFile(new File(['{"a":1}'], 'x.json'))).toBe('{"a":1}');
    await expect(readDocumentFile(new File(['x'.repeat(MAX_DOCUMENT_BYTES + 1)], 'big.json'))).rejects.toThrow(/256 KB/);
  });
});
