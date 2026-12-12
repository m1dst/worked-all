/** 026 T036 (US6; FR-017, FR-018; research R13): a certificate's theme follows from the contest's rules. */
import { describe, expect, it } from 'vitest';
import type { Contest } from '@worked-all/rules-engine';
import scrabble from '../../../../contests/presets/scrabble-2026.json';
import bingo from '../../../../contests/presets/bingo-2028.json';
import parks from '../../../../contests/presets/parks-peaks-2028.json';
import kilometre from '../../../../contests/presets/kilometre-2028.json';
import monthly from '../../../../contests/presets/monthly-2028.json';
import wae from '../../../../contests/presets/wae-2027.json';
import { certificateTheme } from '../../src/public/theme.js';

const theme = (c: unknown) => certificateTheme(c as Contest);

describe('certificateTheme', () => {
  it('tiles for a contest scored by letter values, with its letter table', () => {
    const t = theme(scrabble);
    expect(t.name).toBe('tiles');
    expect(t.tiles?.values.Q).toBe(10);
    expect(t.tiles?.digits).toBe('face');
  });

  it('bingo, outdoors, distance and classic for the other presets', () => {
    expect(theme(bingo)).toEqual({ name: 'bingo' });
    expect(theme(parks)).toEqual({ name: 'outdoors' });
    expect(theme(kilometre)).toEqual({ name: 'distance' });
    expect(theme(monthly)).toEqual({ name: 'classic', continents: [] });
  });

  it("classic carries the continents the rules' valid sets name, for its map", () => {
    expect(theme(wae)).toEqual({ name: 'classic', continents: ['EU'] });
  });

  it('takes the first match: letter values before distance', () => {
    const both = { ...kilometre, points: (scrabble as { points: unknown }).points };
    expect(theme(both).name).toBe('tiles');
  });

  it('finds letter values in a segment’s own rules', () => {
    const seg = structuredClone(monthly) as { period: { segments: { rules?: unknown }[] } };
    seg.period.segments[0]!.rules = { points: (scrabble as { points: unknown }).points };
    expect(theme(seg).name).toBe('tiles');
  });

  it('ignores prose: a contest that only mentions parks in its text stays classic', () => {
    const c = { ...monthly, text: { aim: 'Work potaRef and sotaRef stations for fun.' } };
    expect(theme(c).name).toBe('classic');
  });
});
