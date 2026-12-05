/** 023 T003: letter-value points, secret bonuses and callsign tiles are additive parts of contest@1 (ADR-0023, ADR-0024). */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTEST_SCHEMA, ENGINE_VERSION, validateContest } from '../../src/index.js';
import { contestJsonSchema } from '../../src/schema/json-schema.js';
import { REPO } from '../helpers/fixtures.js';
import { SCRABBLE } from '../helpers/scrabble.js';

const PRESETS = new URL('contests/presets/', REPO);
const monthly = (): Record<string, unknown> => JSON.parse(readFileSync(new URL('monthly-2028.json', PRESETS), 'utf8'));

const LETTERS = { fn: 'letterValues', of: 'call', values: SCRABBLE };
const FP = 'a'.repeat(64);

function withParts(parts: Record<string, unknown>): Record<string, unknown> {
  return { ...monthly(), ...parts };
}

function errors(doc: unknown): { code: string; path: string }[] {
  const r = validateContest(doc);
  return r.ok ? [] : r.errors.map((e) => ({ code: e.code, path: e.path }));
}

describe('schema 023', () => {
  it('keeps the format at contest@1 and bumps the engine to 0.9.0', () => {
    expect(CONTEST_SCHEMA).toBe('worked-all/contest@1');
    expect(ENGINE_VERSION).toBe('0.9.0');
  });

  it('accepts letter-value points on the contest and in a segment', () => {
    const doc = monthly();
    const segments = (doc.period as { segments: Record<string, unknown>[] }).segments;
    segments[0]!.rules = { ...(segments[0]!.rules as object), points: { value: { ...LETTERS, digits: 'face' } } };
    const r = validateContest({ ...doc, points: { value: { ...LETTERS, of: 'baseCall', digits: 'table', partial: true } } });
    expect(r.ok ? r.warnings : r.errors).toEqual([]);
  });

  it('accepts secretBonuses with no commitments yet, and with some', () => {
    for (const commitments of [
      [],
      [
        { scope: 'jan', fingerprint: FP },
        { scope: '*', fingerprint: FP.replace(/a/g, 'b') },
      ],
    ]) {
      const r = validateContest(withParts({ secretBonuses: { multipliers: [2, 3], stack: false, commitments } }));
      expect(r.ok ? r.warnings : r.errors).toEqual([]);
    }
  });

  it('refuses secretBonuses outside its limits', () => {
    const bad = (sb: unknown) => errors(withParts({ secretBonuses: sb }));
    expect(bad({ multipliers: [], commitments: [] })).toContainEqual({ code: 'OUT_OF_RANGE', path: '/secretBonuses/multipliers' });
    expect(bad({ multipliers: [2, 3, 4, 5, 6], commitments: [] })).toContainEqual({ code: 'OUT_OF_RANGE', path: '/secretBonuses/multipliers' });
    expect(bad({ multipliers: [11], commitments: [] })).toContainEqual({ code: 'OUT_OF_RANGE', path: '/secretBonuses/multipliers/0' });
    expect(bad({ multipliers: [2], commitments: [{ scope: 'jan', fingerprint: 'ABC' }] })).toContainEqual({
      code: 'PATTERN',
      path: '/secretBonuses/commitments/0/fingerprint',
    });
    expect(bad({ multipliers: [2], commitments: [{ scope: '', fingerprint: FP }] })).toContainEqual({
      code: 'TOO_SHORT',
      path: '/secretBonuses/commitments/0/scope',
    });
    const many = Array.from({ length: 25 }, (_, i) => ({ scope: `s${i}`, fingerprint: FP }));
    expect(bad({ multipliers: [2], commitments: many })).toContainEqual({ code: 'OUT_OF_RANGE', path: '/secretBonuses/commitments' });
    // A contest file never holds a secret rule (FR-016): the schema has no place for one.
    expect(bad({ multipliers: [2], commitments: [{ scope: 'jan', fingerprint: FP, rules: [] }] })).toContainEqual({
      code: 'UNKNOWN_PROPERTY',
      path: '/secretBonuses/commitments/0/rules',
    });
  });

  it('accepts callsignTiles on a leaderboard', () => {
    const doc = withParts({ points: { value: LETTERS } });
    (doc.leaderboards as Record<string, unknown>[])[0]!.callsignTiles = true;
    const r = validateContest(doc);
    expect(r.ok ? r.warnings : r.errors).toEqual([]);
  });

  it('every existing preset still validates with no warnings', () => {
    for (const f of readdirSync(PRESETS).filter((n) => n.endsWith('.json'))) {
      const r = validateContest(JSON.parse(readFileSync(new URL(f, PRESETS), 'utf8')));
      expect(r.ok ? r.warnings : [...r.errors, ...r.warnings], f).toEqual([]);
    }
  });

  it('the JSON Schema describes the new shapes', () => {
    const s = JSON.stringify(contestJsonSchema());
    for (const word of ['"letterValues"', '"secretBonuses"', '"commitments"', '"callsignTiles"']) expect(s, word).toContain(word);
  });
});

describe('023 T005: Credit.secretRef', () => {
  it('is absent from every existing preset fixture (no secrets anywhere yet)', async () => {
    const { existsSync } = await import('node:fs');
    const { FIXTURES, fullResults, loadFixture } = await import('../helpers/fixtures.js');
    let checked = 0;
    for (const f of readdirSync(PRESETS).filter((n) => n.endsWith('.json'))) {
      const id = f.slice(0, -5);
      if (!existsSync(new URL(`${id}/expected.json`, FIXTURES))) continue;
      expect(JSON.stringify(fullResults(loadFixture(id, new URL(f, PRESETS)))), id).not.toContain('secretRef');
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });
});
