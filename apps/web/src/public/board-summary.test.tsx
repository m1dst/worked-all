/** 021: the leaderboard summary takes the rules page's own words for this table. */
import { describe, expect, it } from 'vitest';
import { summaryOf } from './BoardSummary.js';

const VIEW = {
  title: 'Test 2027',
  tagline: 'One point for every European country.',
  sections: [
    {
      id: 'what-counts',
      heading: 'What counts',
      blocks: [
        { kind: 'paragraph' as const, text: 'You collect European countries.' },
        { kind: 'paragraph' as const, text: 'Extra.' },
      ],
    },
    {
      id: 'how-you-score',
      heading: 'How you score',
      blocks: [
        { kind: 'paragraph' as const, text: 'Each country counts once per band.' },
        { kind: 'paragraph' as const, text: 'Your score is the total.' },
        { kind: 'paragraph' as const, text: 'Third.' },
      ],
    },
    {
      id: 'leaderboards-and-awards',
      heading: 'Leaderboards and awards',
      blocks: [
        { kind: 'paragraph' as const, text: 'There are these leaderboards:' },
        { kind: 'list' as const, items: ['Overall: open to every entrant', 'CW only: open to every entrant; counting CW only'] },
      ],
    },
  ],
};

describe('the leaderboard summary', () => {
  it('gives the tagline, what counts, how you score and this table’s own line', () => {
    expect(summaryOf(VIEW, 'CW only')).toEqual({
      tagline: 'One point for every European country.',
      lines: ['You collect European countries.', 'Each country counts once per band.', 'Your score is the total.'],
      board: 'Open to every entrant; counting CW only',
    });
    expect(summaryOf(VIEW, 'Missing').board).toBeNull();
  });
});
