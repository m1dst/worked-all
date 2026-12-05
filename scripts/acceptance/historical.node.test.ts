/**
 * 014 T008 (AC1, AC6): the inventory behind the golden tests.
 * - AC1: the twelve historical schemes of WORKED_ALL_SPEC §5.9 are all presets, each with a
 *   fixture (logs, entrants, lists) and hand-computed `expected.json`.
 * - AC6: every preset has approved rules text.
 *
 * Scoring and rendering are proved by packages/rules-engine/test/golden/presets.test.ts (cited, not
 * repeated).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const PRESETS = 'contests/presets';
const FIX = join(PRESETS, '__fixtures__');
/** §5.9 "Every past SDARC scheme, expressed", as preset ids. */
export const HISTORICAL = [
  'wac-2015',
  'ukei-2016',
  'wam-2016',
  'wapc-2017',
  'ukei-2018',
  'wap-2019',
  'wap-2020',
  'wae-2021',
  'wam-2022',
  'wapa-2023',
  'was-2023',
  'wae-2025',
];
const presets = readdirSync(PRESETS)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''));

describe('AC1: the twelve historical schemes', () => {
  it('§5.9 names twelve (nine rows, one of them three schemes)', () => {
    const spec = readFileSync('WORKED_ALL_SPEC.md', 'utf8');
    const table = spec.slice(spec.indexOf('### 5.9'), spec.indexOf('### 5.10'));
    const names = [...table.matchAll(/\*\*(Worked All [^*]+|UK\/EI Locators \d{4}|Members \d{4}|Parishes \d{4})\*\*/g)].map((m) => m[1]);
    expect(names).toHaveLength(12);
    expect(HISTORICAL).toHaveLength(12);
  });

  it.each(HISTORICAL)('%s: a preset with a fixture and hand-computed expected results', (id) => {
    expect(presets).toContain(id);
    expect(JSON.parse(readFileSync(join(PRESETS, `${id}.json`), 'utf8')).id).toBe(id);
    const dir = join(FIX, id);
    expect(existsSync(join(dir, 'expected.json')), `${id} expected.json`).toBe(true);
    expect(existsSync(join(dir, 'entrants.json')), `${id} entrants.json`).toBe(true);
    expect(
      readdirSync(dir).some((f) => f.endsWith('.adi')),
      `${id} logs`,
    ).toBe(true);
    const expected = JSON.parse(readFileSync(join(dir, 'expected.json'), 'utf8')) as { boards: Record<string, unknown> };
    expect(Object.keys(expected.boards).length).toBeGreaterThan(0);
  });
});

describe('AC6: every preset has approved rules text', () => {
  it('there are 27 presets', () => {
    expect(presets).toHaveLength(27); // 023: scrabble-2026, scrabble-template
  });

  it.each(presets)('%s: rules.expected.md', (id) => {
    const p = join(FIX, id, 'rules.expected.md');
    expect(existsSync(p), p).toBe(true);
    expect(readFileSync(p, 'utf8').length).toBeGreaterThan(200);
  });
});
