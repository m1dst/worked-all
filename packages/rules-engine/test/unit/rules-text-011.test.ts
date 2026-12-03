/** 011 T008, T015: the rules page for per-segment rules and for Callsign Bingo, generated from the document. */
import { describe, expect, it } from 'vitest';
import { compileContest, renderRules, rulesViewToMarkdown, validateContest, type Contest } from '../../src/index.js';
import { loadFixture, loadRef } from '../helpers/fixtures.js';

const base = loadFixture('wae-core').contest;
const ref = loadRef();
const md = (d: unknown) => {
  const r = validateContest(d);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return rulesViewToMarkdown(renderRules(compileContest(r.contest as Contest, ref)));
};

describe('rules text: per-segment rules', () => {
  const text = md({
    ...base,
    period: {
      start: '2027-01-01T00:00:00Z',
      end: '2027-03-01T00:00:00Z',
      uploadsCloseAt: '2027-03-05T00:00:00Z',
      segments: [
        {
          id: 'jan',
          title: 'January',
          start: '2027-01-01T00:00:00Z',
          end: '2027-02-01T00:00:00Z',
          rules: { entity: { of: 'continent', label: 'continent' }, countOncePer: ['entity'] },
        },
        {
          id: 'feb',
          title: 'February',
          start: '2027-02-01T00:00:00Z',
          end: '2027-03-01T00:00:00Z',
          contacts: { bands: ['6m'] },
          rules: { points: { value: 3 } },
        },
      ],
    },
    leaderboards: [
      { id: 'year', title: 'Year', aggregate: { kind: 'segments' } },
      { id: 'jan', title: 'January', segment: 'jan' },
      { id: 'feb', title: 'February', segment: 'feb', countOncePer: ['entity'] },
    ],
    awards: [],
  });

  it('has a "What counts in" section per segment with rules', () => {
    expect(text).toContain('## What counts in January');
    expect(text).toContain('## What counts in February');
    expect(text).toMatch(
      /## What counts in January\n\n1 January 2027 to 31 January 2027: you collect continents: any continent counts\.\n\nEach continent counts once, scoring 1 point each time\./,
    );
    expect(text).toMatch(/## What counts in February[\s\S]*Only these bands count: 6m\.[\s\S]*scoring 3 points each time\./);
  });

  it('explains the year total and the precedence of a leaderboard’s own rule', () => {
    expect(text).toContain('Each period has its own challenge (below). Your overall score is the total of your scores in each period.');
    expect(text).toContain("February: open to every entrant; February only; this table's own counting rule applies in place of the period's");
  });
});

describe('rules text: Callsign Bingo', () => {
  const text = md({
    ...base,
    entity: { of: 'prefixInitial', label: 'prefix initial', labelPlural: 'prefix initials', validSet: { builtin: 'prefixInitials' } },
    countOncePer: ['entity'],
    aggregate: { kind: 'bingo' },
    leaderboards: [{ id: 'overall', title: 'Overall' }],
    awards: [],
    bingo: { size: 5, freeCentre: true, diagonals: true, points: { square: 1, line: 5, fullHouse: 25 } },
  });

  it('has a "Your card" section: size, free square, lines, points and the fairness sentence', () => {
    expect(text).toContain('## Your card');
    expect(text).toContain('Every entrant has their own 5 × 5 Bingo card of prefix initials from the set above, with a free square in the middle.');
    expect(text).toContain(
      'You complete a line when every square in a row, a column or a diagonal is marked (12 lines in all: Row 1, Row 2 and Row 3 and so on).',
    );
    expect(text).toContain('- 1 point for each marked square');
    expect(text).toContain('- 5 points for each completed line');
    expect(text).toContain('- 25 points for a full house (every square marked)');
    expect(text).toContain('the seed is revealed when uploads close');
    expect(text).toContain('You score from your Bingo card: see "Your card" below.');
  });
});
