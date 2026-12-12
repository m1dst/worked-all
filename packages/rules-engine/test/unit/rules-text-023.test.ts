/** 023 T010 (and T025): the rules page for letter values and per-period multipliers. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileContest, renderRules, rulesViewToMarkdown, withSecrets, type Contest, type LetterValues, type SecretScope } from '../../src/index.js';
import { loadFixture, loadRef, REPO } from '../helpers/fixtures.js';
import { secretContest, secretsFile } from '../helpers/secrets.js';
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

describe('rules text: secret bonuses (023 T025)', () => {
  const ref2 = loadRef();
  const render = (c: Contest, revealed: SecretScope[] = []) => rulesViewToMarkdown(renderRules(compileContest(c, ref2), { revealed }));
  const FP = 'abcdef0123456789'.repeat(4);

  it('says secret bonuses exist, what they can do, when they are revealed, and lists fingerprints, but no rule', () => {
    const c = secretContest([
      { scope: 'jan', fingerprint: FP },
      { scope: 'feb', fingerprint: FP },
    ]);
    const md = render(c);
    expect(md).toContain(
      'This contest has secret bonuses. At certain times, contacts are worth ×2 or ×3 (only the largest applies). They are the same for everyone, fixed before the contest started, and revealed when uploads close at the end of 4 March 2027.',
    );
    expect(md).toContain('- January: abcdef01…');
    expect(md).toContain('- February: abcdef01…');
    expect(md).not.toMatch(/Friday at five|Nine o|Valentine/);
  });

  it('never lists a secret rule from a contest compiled with its secrets', () => {
    const merged = withSecrets(secretContest([{ scope: 'jan', fingerprint: FP }]), secretsFile().scopes);
    expect(render(merged)).not.toMatch(/Friday at five|Nine o|Valentine|Secret bonus ×/);
  });

  it('lists the revealed rules under their periods', () => {
    const md = render(secretContest([{ scope: 'jan', fingerprint: FP }]), [secretsFile().scopes[0]!]);
    // Owner, 2026-12-12: a table, one row per bonus.
    expect(md).toContain('**Secret bonuses, now revealed**');
    expect(md).toContain('| Bonus | When | Points |');
    expect(md).toContain('| Friday at five | Fridays from 17:00 to 17:59 UTC | ×3 |');
    expect(md).toContain('| Nine o’clock | 09:00 UTC, every day | ×2 |');
    // February has no rules of its own, but its revealed bonus still gets a section.
    expect(render(secretContest([{ scope: 'feb', fingerprint: FP }]), [secretsFile().scopes[1]!])).toContain('| Valentine’s Day | The 14th, all day | ×2 |');
  });

  it('says when the bonuses are still to be drawn', () => {
    expect(render(secretContest([]))).toContain("The secret bonuses haven't been drawn yet.");
  });
});

describe('rules text: bonus times by month (owner, 2026-12-12)', () => {
  const scrabble2026 = (): Contest => JSON.parse(readFileSync(new URL('contests/presets/scrabble-2026.json', REPO), 'utf8')) as Contest;

  it('shows month-by-month bonuses as one table: a row per month, a column per multiplier', () => {
    const md = page(scrabble2026());
    expect(md).toContain('**Bonus times (UTC)**');
    expect(md).toContain('| Month | Treble points (×3) | Double points (×2) |');
    expect(md).toContain('| January | Friday at five: on a Friday between 17:00 and 17:59 | Nine o’clock: at 09:00 |');
    // Several bonuses for one multiplier share a cell; a name that only repeats the time is left out.
    expect(md).toContain(
      '| July | Independence Day: on the 4th | A 7 in the hour: the hour is 7 or 17; A 7 in the minute: the minute is 7, 17, 27, 37, 47 or 57 |',
    );
    expect(md).toContain('| April | On the 15th | On the first Sunday of the month |');
    expect(md).toContain('If several multipliers apply, only the largest counts.');
    expect(md).not.toContain('points are multiplied by');
    // Eleven months, eleven rows, in order.
    const rows = md
      .slice(md.indexOf('**Bonus times (UTC)**'))
      .split('\n\n')[1]!
      .split('\n')
      .filter((l) => /^\| (January|February|March|April|May|June|July|August|September|October|November|December) \|/.test(l));
    expect(rows.map((r) => r.split(' | ')[0]!.slice(2))).toEqual([
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
    ]);
  });

  it('a month with no bonus of one multiplier shows a dash, and a third multiplier gets its own column', () => {
    const c = withLetters();
    c.points.multipliers = [
      { when: { month: { eq: 2 }, day: { eq: 14 } }, times: 2, label: 'February: Valentine’s Day' },
      { when: { month: { eq: 1 } }, times: 5, label: 'January' },
    ];
    const md = page(c);
    expect(md).toContain('| Month | Points ×5 | Double points (×2) |');
    expect(md).toContain('| January | All month | — |');
    expect(md).toContain('| February | — | Valentine’s Day: on the 14th |');
  });

  it('keeps the sentences when any multiplier isn’t limited to one month, or there is only one', () => {
    const c = withLetters();
    c.points.multipliers = [
      { when: { month: { eq: 1 }, hour: { eq: 9 }, minute: { eq: 0 } }, times: 2, label: 'A' },
      { when: { weekday: { eq: 'MON' }, nthWeekdayOfMonth: { eq: 1 } }, times: 3, label: 'B' },
    ];
    let md = page(c);
    expect(md).not.toContain('Bonus times');
    expect(md).toContain('A: points are multiplied by 2 when in January at 09:00 UTC.');
    c.points.multipliers = [{ when: { month: { in: [1, 2] } }, times: 2, label: 'C' }, c.points.multipliers[0]!];
    md = page(c);
    expect(md).not.toContain('Bonus times');
    c.points.multipliers = [c.points.multipliers[1]!];
    expect(page(c)).not.toContain('Bonus times');
  });
});
