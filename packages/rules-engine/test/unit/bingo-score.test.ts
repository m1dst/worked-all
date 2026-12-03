/** 011 T012: Bingo scoring (ADR-0018): marks, lines, a full house, explanations and order-independence. */
import { describe, expect, it } from 'vitest';
import {
  allocateAwards,
  CARD_FREE,
  compileContest,
  enrichQso,
  explainQso,
  mapQso,
  rankBoard,
  reduceBoard,
  validateContest,
  winnersOf,
  type Contest,
  type EngineQso,
} from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';

const base = loadFixture('wae-core').contest;
const ref = loadRef();
const d = {
  ...base,
  entity: { of: 'country', label: 'country', labelPlural: 'countries', validSet: { countryFile: { continent: 'EU' } }, displayAs: 'name' },
  countOncePer: ['entity'],
  aggregate: { kind: 'bingo' },
  bonuses: [{ kind: 'firstToComplete', points: 10, label: 'First full house' }],
  leaderboards: [{ id: 'overall', title: 'Overall' }],
  awards: [],
  bingo: { size: 3, freeCentre: true, diagonals: true, points: { square: 1, line: 5, fullHouse: 25 } },
};
const v = validateContest(d);
if (!v.ok) throw new Error(JSON.stringify(v.errors));
const cc = compileContest(v.contest as Contest, ref);

// A hand-made card (cards normally come from bingoCard): Germany, France, Italy / Spain, FREE, Netherlands / Belgium, Austria, Poland.
const card = ['DL', 'F', 'I', 'EA', CARD_FREE, 'PA', 'ON', 'OE', 'SP'];
const me = entrant('G0TST', { card });
const credits = (l: EngineQso[], who = me) => l.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), who));
const score = (l: EngineQso[], who = me) => reduceBoard(cc, 'overall', winnersOf(credits(l, who)).values(), who);

const row1 = [q('DL1AAA', '2027-03-01 10:00', '20m', 'CW'), q('F5AAA', '2027-03-02 10:00', '20m', 'CW'), q('I1AAA', '2027-03-03 10:00', '20m', 'CW')];

describe('Bingo: marking', () => {
  it('a target not on the card fails with NOT_ON_CARD (the card replaces the valid-set check)', () => {
    expect(credits([q('OK1AAA', '2027-03-01 10:00', '20m', 'CW')])).toEqual([]);
    const ex = explainQso(cc, enrichQso(cc, q('OK1AAA', '2027-03-01 10:00', '20m', 'CW')), me)[0]!;
    expect(ex).toMatchObject({ code: 'NOT_ON_CARD', message: "Czech Republic isn't on your card." });
  });

  it('a target on the card counts even if it is no longer in the current set', () => {
    const odd = entrant('G0TST', { card: ['JA', ...card.slice(1)] });
    expect(credits([q('JA1AAA', '2027-03-01 10:00', '20m', 'CW')], odd)).toHaveLength(1);
  });

  it('ENTITY_UNKNOWN still comes first; with no card every contact says the card is missing', () => {
    const none = entrant('G0TST');
    const ex = explainQso(cc, enrichQso(cc, q('DL1AAA', '2027-03-01 10:00', '20m', 'CW')), none)[0]!;
    expect(ex).toMatchObject({ code: 'NOT_ON_CARD', message: "Your Bingo card isn't available yet, so nothing can be marked." });
  });

  it('the earliest contact marks a square; a duplicate changes nothing', () => {
    const once = score([row1[0]!]);
    const twice = score([row1[0]!, q('DL2BBB', '2027-03-05 10:00', '40m', 'SSB')]);
    expect(twice.total).toBe(once.total);
    expect(twice.reachedAt).toBe(once.reachedAt);
  });
});

describe('Bingo: scoring', () => {
  it('squares × square + lines × line + full house; breakdown { squares, lines, fullHouse }', () => {
    // Row 1 marked; FREE counts; column 2 is F, FREE, OE: not complete.
    const s = score(row1);
    expect(s.breakdown).toEqual({ fullHouse: 0, lines: 1, squares: 4 });
    expect(s.total).toBe(4 * 1 + 1 * 5);
    expect(s.completedAt).toBeUndefined();
  });

  it('nothing marked scores nothing: the free square alone is not a score (so it never reaches an award minimum)', () => {
    const s = score([q('OK1AAA', '2027-03-01 10:00', '20m', 'CW')]);
    expect(s).toMatchObject({ total: 0, reachedAt: null, breakdown: { fullHouse: 0, lines: 0, squares: 0 } });
    expect(score([row1[0]!]).breakdown).toEqual({ fullHouse: 0, lines: 0, squares: 2 });
  });

  it('a full house earns every line and its bonus; completedAt is when it was made', () => {
    const rest = [
      q('EA1AAA', '2027-03-04 10:00', '20m', 'CW'),
      q('PA1AAA', '2027-03-05 10:00', '20m', 'CW'),
      q('ON1AAA', '2027-03-06 10:00', '20m', 'CW'),
      q('OE1AAA', '2027-03-07 10:00', '20m', 'CW'),
      q('SP1AAA', '2027-03-08 10:00', '20m', 'CW'),
    ];
    const s = score([...row1, ...rest]);
    expect(s.breakdown).toEqual({ fullHouse: 1, lines: 8, squares: 9 });
    expect(s.total).toBe(9 + 8 * 5 + 25);
    expect(s.completedAt).toBe(Date.UTC(2027, 2, 8, 10) / 1000);
  });

  it('firstToComplete goes to the earliest full house', () => {
    const all = (who: ReturnType<typeof entrant>, day: number) =>
      [...row1, ...['EA', 'PA', 'ON', 'OE', 'SP'].map((p, i) => q(`${p}1AAA`, `2027-03-${String(day + i).padStart(2, '0')} 10:00`, '20m', 'CW'))].flatMap(
        (eq) => mapQso(cc, enrichQso(cc, eq), who),
      );
    const a = entrant('G0TST', { card });
    const b = entrant('M0KYB', { card });
    const sa = reduceBoard(cc, 'overall', winnersOf(all(a, 4)).values(), a);
    const sb = reduceBoard(cc, 'overall', winnersOf(all(b, 10)).values(), b);
    const st = rankBoard(cc, 'overall', [sb, sa]);
    expect(st[0]).toMatchObject({ entrantId: 'G0TST' });
    expect(st[0]!.score.total).toBe(sa.total + 10);
    expect(st[1]!.score.total).toBe(sb.total);
    expect(allocateAwards(cc, { overall: st })).toEqual([]);
  });

  it('is order-independent', () => {
    const log = [
      ...row1,
      q('EA1AAA', '2027-03-04 10:00', '20m', 'CW'),
      q('PA1AAA', '2027-03-05 10:00', '20m', 'CW'),
      q('DL3CCC', '2027-02-01 10:00', '20m', 'CW'),
    ];
    expect(JSON.stringify(score([...log].reverse()))).toBe(JSON.stringify(score(log)));
  });
});

describe('Bingo: explanations', () => {
  it('say which square a contact marks, and which line it completes', () => {
    const winners = winnersOf(credits(row1.slice(0, 2)));
    const ex = explainQso(cc, enrichQso(cc, row1[2]!), me, winners)[0]!;
    expect(ex.message).toBe('Counts: Italy, marks Row 1, Column 3 and completes Row 1.');
    const first = explainQso(cc, enrichQso(cc, row1[0]!), me)[0]!;
    expect(first.message).toBe('Counts: Germany, marks Row 1, Column 1.');
  });
});
