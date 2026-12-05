/// <reference types="vite/client" />
/**
 * 002 T002 / T077 (FR-041): every preset and fixture, bundled at build time (no file system), gives
 * the hand-computed results and the approved rules text in each runtime this file runs in:
 * Node, the Workers runtime (workerd) and a browser environment (jsdom).
 */
import { describe, expect, it } from 'vitest';
import { compileContest, renderRules, rulesViewToMarkdown, validateContest } from '../../src/index.js';
import type { Contest } from '../../src/index.js';
import { fixtureFrom, fullResults } from '../helpers/pipeline.js';

const ROOT = '../../../../contests/presets/';
const presets = import.meta.glob('../../../../contests/presets/*.json', { eager: true, import: 'default' }) as Record<string, Contest>;
const files = import.meta.glob('../../../../contests/presets/__fixtures__/**/*.{json,adi,dat,md,txt}', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;
// The full shipped lists (003 T059): every fixture scores against them.
const shipped = Object.values(
  import.meta.glob('../../../../contests/lists/*.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>,
);

const cty = files[`${ROOT}__fixtures__/_shared/cty-test.dat`]!;
const fixtureNames = [...new Set(Object.keys(files).flatMap((p) => /__fixtures__\/([^/_][^/]*)\/expected\.json$/.exec(p)?.slice(1) ?? []))].sort();

function contestFor(name: string): Contest {
  return presets[`${ROOT}${name}.json`] ?? (JSON.parse(files[`${ROOT}__fixtures__/${name}/contest.json`]!) as Contest);
}

function fixture(name: string) {
  const dir = `${ROOT}__fixtures__/${name}/`;
  const logs: Record<string, string> = {};
  const lists: string[] = [...shipped];
  for (const [path, text] of Object.entries(files)) {
    if (!path.startsWith(dir)) continue;
    const log = /log-([A-Z0-9]+)\.adi$/.exec(path);
    if (log) logs[log[1]!] = text;
    if (path.startsWith(`${dir}lists/`)) lists.push(text);
  }
  const seed = files[`${dir}seed.txt`];
  return fixtureFrom(contestFor(name), { entrants: files[`${dir}entrants.json`]!, lists, logs, cty, ...(seed ? { seed } : {}) });
}

describe(`all presets and fixtures, in this runtime`, () => {
  it('finds every fixture (bundled at build time)', () => {
    expect(fixtureNames.length).toBeGreaterThanOrEqual(15);
    expect(Object.keys(presets)).toHaveLength(27); // 023: scrabble-2026, scrabble-template
  });
  for (const name of fixtureNames) {
    it(`${name}: validates, scores to the hand-computed results, and renders the approved rules text`, () => {
      const contest = contestFor(name);
      const v = validateContest(contest);
      expect(v.ok ? [] : v.errors).toEqual([]);
      const f = fixture(name);
      const expected = JSON.parse(files[`${ROOT}__fixtures__/${name}/expected.json`]!) as Record<string, unknown>;
      const actual = JSON.parse(JSON.stringify(fullResults(f))) as Record<string, unknown>;
      // Compare the sections the hand-written expectations cover (wae-core predates standings and awards).
      expect(Object.fromEntries(Object.keys(expected).map((k) => [k, actual[k]]))).toEqual(expected);
      const md = files[`${ROOT}__fixtures__/${name}/rules.expected.md`];
      if (md !== undefined) expect(rulesViewToMarkdown(renderRules(compileContest(f.contest, f.ref)))).toBe(md);
    });
  }
});
