/** 011 T003: the schema gains per-segment rules and Bingo as optional parts of contest@1 (research R1). */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTEST_SCHEMA, ENGINE_VERSION, validateContest } from '../../src/index.js';
import { contestJsonSchema } from '../../src/schema/json-schema.js';
import { REPO } from '../helpers/fixtures.js';

const PRESETS = new URL('contests/presets/', REPO);

describe('schema 011', () => {
  it('stays worked-all/contest@1, and the engine is at least 0.6.0', () => {
    expect(CONTEST_SCHEMA).toBe('worked-all/contest@1');
    const [major, minor] = ENGINE_VERSION.split('.').map(Number);
    expect(major === 0 && minor! >= 6).toBe(true);
  });

  it('the JSON Schema describes segment rules, bingo and the new aggregates', () => {
    const s = JSON.stringify(contestJsonSchema());
    for (const word of ['"rules"', '"bingo"', '"freeCentre"', '"diagonals"', '"fullHouse"', '"segments"', '"combine"', '"entered"'])
      expect(s, word).toContain(word);
  });

  it('every preset still validates with no warnings', () => {
    const files = readdirSync(PRESETS).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(13);
    for (const f of files) {
      const r = validateContest(JSON.parse(readFileSync(new URL(f, PRESETS), 'utf8')));
      expect(r.ok ? r.warnings : [...r.errors, ...r.warnings], f).toEqual([]);
    }
  });
});
