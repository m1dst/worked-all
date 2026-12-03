/** 010 T014: where a draft can start (FR-001) and the sample logs (FR-005). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeApi } from '../test-api.js';
import { contestDocument, presetText, presets, readDocumentFile, sampleLogs, MAX_DOCUMENT_BYTES } from './sources.js';

afterEach(() => vi.unstubAllGlobals());

describe('presets', () => {
  it('lists every shipped preset by title and year, newest first', () => {
    const list = presets();
    expect(list.length).toBe(15);
    // 011's two 2028 presets come first, then WAE 2027.
    expect(
      list
        .slice(0, 2)
        .map((p) => p.id)
        .sort(),
    ).toEqual(['bingo-2028', 'monthly-2028']);
    expect(list[2]).toMatchObject({ id: 'wae-2027', title: 'Worked All Europe 2027', year: 2027 });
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
