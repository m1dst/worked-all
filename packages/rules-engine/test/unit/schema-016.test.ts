/** 016 T004: `firstOf` dimensions and the `eachValue` bonus are additive parts of contest@1 (research R10). */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateContest } from '../../src/index.js';
import { contestJsonSchema } from '../../src/schema/json-schema.js';
import { REPO } from '../helpers/fixtures.js';

const PRESETS = new URL('contests/presets/', REPO);
const parks = (): Record<string, unknown> => JSON.parse(readFileSync(new URL('parks-2028.json', PRESETS), 'utf8'));

function withParts(parts: Record<string, unknown>): Record<string, unknown> {
  return { ...parks(), ...parts };
}

function errors(doc: unknown): { code: string; path: string }[] {
  const r = validateContest(doc);
  return r.ok ? [] : r.errors.map((e) => ({ code: e.code, path: e.path }));
}

describe('schema 016', () => {
  it('accepts a firstOf dimension and an eachValue bonus', () => {
    const doc = withParts({
      dimensions: { ref: { firstOf: ['potaRef', 'wwffRef'] } },
      entity: { of: 'ref', label: 'reference' },
      bonuses: [{ kind: 'eachValue', of: 'potaRef', points: 5, label: 'X' }],
    });
    const r = validateContest(doc);
    expect(r.ok ? r.warnings : r.errors).toEqual([]);
  });

  it('refuses firstOf with one name, or nine', () => {
    expect(errors(withParts({ dimensions: { ref: { firstOf: ['potaRef'] } } }))).toContainEqual({ code: 'OUT_OF_RANGE', path: '/dimensions/ref/firstOf' });
    const nine = ['potaRef', 'wwffRef', 'sotaRef', 'iota', 'sig', 'sigInfo', 'state', 'cnty', 'satName'];
    expect(errors(withParts({ dimensions: { ref: { firstOf: nine } } }))).toContainEqual({ code: 'OUT_OF_RANGE', path: '/dimensions/ref/firstOf' });
  });

  it('refuses firstOf together with a classification', () => {
    const e = errors(withParts({ dimensions: { ref: { firstOf: ['potaRef', 'wwffRef'], map: { A: ['x'] } } } }));
    expect(e).toContainEqual({ code: 'UNKNOWN_PROPERTY', path: '/dimensions/ref/map' });
  });

  it('refuses an eachValue bonus without of, or with 0 points', () => {
    expect(errors(withParts({ bonuses: [{ kind: 'eachValue', points: 5, label: 'X' }] }))).toContainEqual({ code: 'MISSING_PROPERTY', path: '/bonuses/0/of' });
    expect(errors(withParts({ bonuses: [{ kind: 'eachValue', of: 'potaRef', points: 0, label: 'X' }] }))).toContainEqual({
      code: 'OUT_OF_RANGE',
      path: '/bonuses/0/points',
    });
  });

  it('every existing preset still validates with no warnings', () => {
    for (const f of readdirSync(PRESETS).filter((n) => n.endsWith('.json'))) {
      const r = validateContest(JSON.parse(readFileSync(new URL(f, PRESETS), 'utf8')));
      expect(r.ok ? r.warnings : [...r.errors, ...r.warnings], f).toEqual([]);
    }
  });

  it('the JSON Schema describes both new shapes', () => {
    const s = JSON.stringify(contestJsonSchema());
    for (const word of ['"firstOf"', '"eachValue"']) expect(s, word).toContain(word);
  });
});
