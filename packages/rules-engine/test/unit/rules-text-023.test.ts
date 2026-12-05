/** 023 T010 (and T025): the rules page for letter values and per-period multipliers. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileContest, renderRules, rulesViewToMarkdown, type Contest, type LetterValues } from '../../src/index.js';
import { loadFixture, REPO } from '../helpers/fixtures.js';
import { SCRABBLE } from '../helpers/scrabble.js';

const ref = loadFixture('monthly-2028', new URL('contests/presets/monthly-2028.json', REPO)).ref;
const monthly = (): Contest => JSON.parse(readFileSync(new URL('contests/presets/monthly-2028.json', REPO), 'utf8')) as Contest;
const page = (c: Contest) => rulesViewToMarkdown(renderRules(compileContest(c, ref)));
const withLetters = (lv: Partial<LetterValues> = {}): Contest => ({
  ...monthly(),
  entity: { of: 'call', label: 'callsign' },
  countOncePer: ['entity', 'date', 'hour', 'minute', 'band', 'mode'],
  points: { value: { fn: 'letterValues', of: 'call', values: SCRABBLE, ...lv } },
});

describe('rules text: letter values', () => {
  it('explains the table grouped by value, digits, other characters and a worked example', () => {
    const md = page(withLetters());
    expect(md).toContain('Each contact scores the letters of the worked callsign, like a Scrabble word:');
    expect(md).toContain('1 point: A, E, I, L, N, O, R, S, T, U');
    expect(md).toContain('2 points: D, G');
    expect(md).toContain('3 points: B, C, M, P');
    expect(md).toContain('4 points: F, H, V, W, Y');
    expect(md).toContain('5 points: K');
    expect(md).toContain('8 points: J, X');
    expect(md).toContain('10 points: Q, Z');
    expect(md).toContain('Digits score their face value; any other character scores nothing.');
    expect(md).toContain('For example, K1ABC = 5 + 1 + 1 + 3 + 3 = 13 points.');
  });

  it('says when the base callsign is scored, when digits come from the table, and when missing letters score nothing', () => {
    const md = page(withLetters({ of: 'baseCall', digits: 'table', partial: true, values: { ...SCRABBLE, '1': 2 } }));
    expect(md).toContain("the letters of the worked station's base callsign (without /P, /M or a prefix)");
    expect(md).toContain('2 points: 1, D, G');
    expect(md).toContain(
      'Digits score as listed, and a digit not listed scores nothing; a letter not listed scores nothing; any other character scores nothing.',
    );
    expect(md).toContain('For example, K1ABC = 5 + 2 + 1 + 3 + 3 = 14 points.');
  });

  it('describes the last day of the month', () => {
    const c = withLetters();
    c.points.multipliers = [{ when: { dayFromMonthEnd: { eq: 1 } }, times: 2, label: 'Month end' }];
    expect(page(c)).toContain('Month end: points are multiplied by 2 when on the last day of the month.');
    c.points.multipliers = [{ when: { dayFromMonthEnd: { eq: 3 } }, times: 2, label: 'Nearly' }];
    expect(page(c)).toContain('Nearly: points are multiplied by 2 when 2 days before the last day of the month.');
  });

  it('reads fixed times, the nth weekday and Friday the 13th naturally', () => {
    const c = withLetters();
    c.points.multipliers = [
      { when: { hour: { eq: 9 }, minute: { eq: 0 } }, times: 2, label: 'A' },
      { when: { weekday: { eq: 'MON' }, nthWeekdayOfMonth: { eq: 1 } }, times: 3, label: 'B' },
      { when: { weekday: { eq: 'FRI' }, day: { eq: 13 } }, times: 3, label: 'C' },
      { when: { weekday: { eq: 'THU' }, hour: { eq: 11 }, minute: { eq: 11 } }, times: 2, label: 'D' },
    ];
    const md = page(c);
    expect(md).toContain('A: points are multiplied by 2 when at 09:00 UTC.');
    expect(md).toContain('B: points are multiplied by 3 when on the first Monday of the month.');
    expect(md).toContain('C: points are multiplied by 3 when on a Friday the 13th.');
    expect(md).toContain('D: points are multiplied by 2 when on a Thursday at 11:11 UTC.');
  });
});

describe('rules text: a period lists its own multipliers', () => {
  it('shows each segment multiplier, and that only the largest counts', () => {
    const c = withLetters();
    const seg = c.period.segments![0]!;
    seg.rules = {
      ...seg.rules,
      points: {
        value: c.points.value,
        multipliers: [
          { when: { day: { eq: 28 } }, times: 3, label: 'The 28th' },
          { when: { day: { eq: 14 } }, times: 2, label: 'The 14th' },
        ],
      },
    };
    const md = page(c);
    expect(md).toContain('The 28th: points are multiplied by 3 when on the 28th.');
    expect(md).toContain('The 14th: points are multiplied by 2 when on the 14th.');
    expect(md).toContain('If several multipliers apply, only the largest counts.');
  });
});
