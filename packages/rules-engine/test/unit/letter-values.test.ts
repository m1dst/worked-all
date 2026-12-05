/** 023 T007: letter-value points (ADR-0023, contracts/engine.md "Letter values"). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { letterValue, validateContest, type LetterValues } from '../../src/index.js';
import { REPO } from '../helpers/fixtures.js';
import { SCRABBLE } from '../helpers/scrabble.js';

const lv = (over: Partial<LetterValues> = {}): LetterValues => ({ fn: 'letterValues', of: 'call', values: SCRABBLE, ...over });

describe('letterValue', () => {
  it('scores K1ABC as 13, character by character', () => {
    expect(letterValue('K1ABC', lv())).toEqual({
      total: 13,
      parts: [
        { ch: 'K', value: 5 },
        { ch: '1', value: 1 },
        { ch: 'A', value: 1 },
        { ch: 'B', value: 3 },
        { ch: 'C', value: 3 },
      ],
    });
  });

  it('scores the /P of the full call, and nothing for the stroke', () => {
    const base = letterValue('G4ABC', lv()).total;
    const r = letterValue('G4ABC/P', lv());
    expect(r.total).toBe(base + 3);
    expect(r.parts.find((p) => p.ch === '/')).toEqual({ ch: '/', value: 0 });
  });

  it('upper-cases what it is given', () => {
    expect(letterValue('k1abc', lv()).total).toBe(13);
  });

  it('scores digits at face value by default, or from the table', () => {
    expect(letterValue('9', lv()).total).toBe(9);
    expect(letterValue('90', lv({ digits: 'table', values: { ...SCRABBLE, '9': 2 } })).total).toBe(2);
  });

  it('a partial table scores missing letters as 0', () => {
    expect(letterValue('QZX', lv({ partial: true, values: { Q: 10 } })).total).toBe(10);
  });

  it('scores other characters (and letters outside A-Z) as 0', () => {
    expect(letterValue('-', lv()).total).toBe(0);
    expect(letterValue('É', lv()).total).toBe(0);
  });
});

describe('letter-value validation', () => {
  const monthly = (): Record<string, unknown> => JSON.parse(readFileSync(new URL('contests/presets/monthly-2028.json', REPO), 'utf8'));
  const errors = (value: unknown) => {
    const r = validateContest({ ...monthly(), points: { value } });
    return r.ok ? [] : r.errors.map((e) => ({ code: e.code, path: e.path }));
  };

  it('accepts the Scrabble table', () => {
    expect(errors(lv())).toEqual([]);
  });

  it('names missing letters', () => {
    const rest = Object.fromEntries(Object.entries(SCRABBLE).filter(([c]) => c !== 'Q' && c !== 'Z'));
    const r = validateContest({ ...monthly(), points: { value: lv({ values: rest }) } });
    expect(r.ok).toBe(false);
    const e = !r.ok ? r.errors.find((x) => x.code === 'LETTER_VALUES_INCOMPLETE') : undefined;
    expect(e?.path).toBe('/points/value/values');
    expect(e?.message).toContain('Q, Z');
  });

  it('refuses keys that are not one letter or digit', () => {
    expect(errors(lv({ values: { ...SCRABBLE, AB: 1 } }))).toContainEqual({ code: 'LETTER_VALUES_BAD_KEY', path: '/points/value/values/AB' });
    expect(errors(lv({ values: { ...SCRABBLE, '/': 1 } }))).toContainEqual({ code: 'LETTER_VALUES_BAD_KEY', path: '/points/value/values/~1' });
    expect(errors(lv({ values: { ...SCRABBLE, a: 1 } }))).toContainEqual({ code: 'LETTER_VALUES_BAD_KEY', path: '/points/value/values/a' });
  });

  it('refuses values outside 0 to 100 or not whole', () => {
    for (const bad of [-1, 101])
      expect(errors(lv({ values: { ...SCRABBLE, A: bad } }))).toContainEqual({ code: 'OUT_OF_RANGE', path: '/points/value/values/A' });
    expect(errors(lv({ values: { ...SCRABBLE, A: 1.5 } }))).toContainEqual({ code: 'WRONG_TYPE', path: '/points/value/values/A' });
  });

  it('refuses digit values when digits score their face value', () => {
    expect(errors(lv({ values: { ...SCRABBLE, '7': 1 } }))).toContainEqual({ code: 'LETTER_VALUES_DIGIT_CONFLICT', path: '/points/value/values/7' });
    expect(errors(lv({ digits: 'table', values: { ...SCRABBLE, '7': 1 } }))).toEqual([]);
  });

  it('only scores call or baseCall', () => {
    expect(errors({ ...lv(), of: 'grid' }).map((e) => e.path)).toContain('/points/value/of');
  });

  it('checks a segment’s own letter values too', () => {
    const doc = monthly();
    const seg = (doc.period as { segments: Record<string, unknown>[] }).segments[0]!;
    seg.rules = { ...(seg.rules as object), points: { value: lv({ values: { ...SCRABBLE, AB: 1 } }) } };
    const r = validateContest(doc);
    expect(!r.ok && r.errors.map((e) => e.code)).toContain('LETTER_VALUES_BAD_KEY');
  });
});
