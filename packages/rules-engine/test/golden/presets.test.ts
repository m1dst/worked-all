/**
 * 002 T077 (grows with each preset): every preset validates cleanly, scores its fixture to the
 * hand-computed results, and renders its approved rules text.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileContest, renderRules, rulesViewToMarkdown, validateContest } from '../../src/index.js';
import { expectGoldenJson, expectGoldenText } from '../helpers/golden.js';
import { FIXTURES, fullResults, loadFixture, REPO } from '../helpers/fixtures.js';

const PRESETS = new URL('contests/presets/', REPO);
const presets = readdirSync(PRESETS)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.slice(0, -5))
  .sort();

describe('presets', () => {
  it('there are presets to check', () => expect(presets.length).toBeGreaterThan(0));

  for (const id of presets) {
    describe(id, () => {
      const file = new URL(`${id}.json`, PRESETS);
      it('validates with no errors or warnings', () => {
        const r = validateContest(JSON.parse(readFileSync(file, 'utf8')));
        expect(r.ok ? r.warnings : [...r.errors, ...r.warnings]).toEqual([]);
        expect(r.ok && r.contest.id).toBe(id);
      });
      const hasFixture = existsSync(new URL(`${id}/expected.json`, FIXTURES));
      it.runIf(hasFixture)('scores its fixture to the hand-computed results', () => {
        expectGoldenJson(fullResults(loadFixture(id, file)), new URL(`${id}/expected.json`, FIXTURES));
      });
      it.runIf(hasFixture)('renders its approved rules text', () => {
        const f = loadFixture(id, file);
        expectGoldenText(rulesViewToMarkdown(renderRules(compileContest(f.contest, f.ref))), new URL(`${id}/rules.expected.md`, FIXTURES));
      });
    });
  }
});
