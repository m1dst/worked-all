/** 002 T035: golden rules text, and the text follows the rules (mutation check). */
import { describe, expect, it } from 'vitest';
import { compileContest, renderRules, rulesViewToMarkdown } from '../../src/index.js';
import type { Contest } from '../../src/index.js';
import { expectGoldenText } from '../helpers/golden.js';
import { FIXTURES, loadFixture, loadRef } from '../helpers/fixtures.js';

const f = loadFixture('wae-core');
const md = (c: Contest) => rulesViewToMarkdown(renderRules(compileContest(c, loadRef())));

describe('rules text', () => {
  it('wae-core renders to its approved Markdown', () => {
    expectGoldenText(md(f.contest), new URL('wae-core/rules.expected.md', FIXTURES));
  });
  it('changing countOncePer changes the "How you score" section', () => {
    const howYouScore = (text: string) => text.slice(text.indexOf('## How you score'), text.indexOf('\n## ', text.indexOf('## How you score') + 1));
    const before = howYouScore(md(f.contest));
    const after = howYouScore(md({ ...f.contest, countOncePer: ['entity'] }));
    expect(after).not.toBe(before);
    expect(after).toContain('Each country counts once, scoring 1 point each time.');
  });
});
