/** 011 T011: Bingo cards from a frozen set and a seed (ADR-0018), and their lines. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  bingoCard,
  bingoDefinition,
  bingoDrawSet,
  bingoMembers,
  CARD_FREE,
  cardLines,
  compileContest,
  validateContest,
  type Contest,
} from '../../src/index.js';
import { FIXTURES, loadFixture, loadRef, REPO } from '../helpers/fixtures.js';

const base = loadFixture('wae-core').contest;
const ref = loadRef();
const doc = (bingo: Partial<NonNullable<Contest['bingo']>> = {}, over: Partial<Contest> = {}): Contest => {
  const d = {
    ...base,
    entity: { of: 'prefixInitial', label: 'prefix initial', labelPlural: 'prefix initials', validSet: { builtin: 'prefixInitials' } },
    countOncePer: ['entity'],
    aggregate: { kind: 'bingo' },
    leaderboards: [{ id: 'overall', title: 'Overall' }],
    awards: [],
    bingo: { size: 5, freeCentre: true, diagonals: true, points: { square: 1, line: 5, fullHouse: 25 }, ...bingo },
    ...over,
  };
  const r = validateContest(d);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.contest;
};
const cc = compileContest(doc(), ref);
const members = bingoMembers(cc);

describe('bingoMembers', () => {
  it('is the valid set, sorted canonically', () => {
    expect(members).toHaveLength(34);
    expect(members).toEqual([...members].sort());
  });

  it('bingoDrawSet gives the same set from the document and its reference data, without compiling the contest', () => {
    expect(bingoDrawSet(doc(), ref)).toEqual(members);
    const eu = doc({ size: 3 }, { entity: { of: 'country', label: 'country', validSet: { countryFile: { continent: 'EU' } } } });
    expect(bingoDrawSet(eu, ref)).toEqual(bingoMembers(compileContest(eu, ref)));
  });
});

describe('bingoCard', () => {
  it('gives size² squares: distinct targets from the set, FREE at the centre', () => {
    const card = bingoCard(members, cc, 'seed-1', 'G0TST');
    expect(card).toHaveLength(25);
    expect(card[12]).toBe(CARD_FREE);
    const targets = card.filter((t) => t !== CARD_FREE);
    expect(new Set(targets).size).toBe(24);
    for (const t of targets) expect(members).toContain(t);
  });

  it('is the same for the same inputs, and different for another callsign or seed', () => {
    const a = bingoCard(members, cc, 'seed-1', 'G0TST');
    expect(bingoCard(members, cc, 'seed-1', 'g0tst')).toEqual(a);
    expect(bingoCard(members, cc, 'seed-1', 'M0KYB')).not.toEqual(a);
    expect(bingoCard(members, cc, 'seed-2', 'G0TST')).not.toEqual(a);
  });

  it('a title change keeps the cards; a size change changes them', () => {
    const a = bingoCard(members, cc, 'seed-1', 'G0TST');
    expect(bingoCard(members, compileContest(doc({}, { title: 'Renamed' }), ref), 'seed-1', 'G0TST')).toEqual(a);
    expect(bingoCard(members, compileContest(doc({ size: 3, freeCentre: false }), ref), 'seed-1', 'G0TST')).toHaveLength(9);
    expect(bingoCard(members, compileContest(doc({ diagonals: false }), ref), 'seed-1', 'G0TST')).not.toEqual(a);
  });

  it('draws from the frozen members, whatever the current set holds', () => {
    const frozen = members.filter((m) => m !== 'Z');
    const a = bingoCard(frozen, cc, 'seed-1', 'G0TST');
    expect(a).not.toContain('Z');
    expect(bingoCard(frozen, cc, 'seed-1', 'G0TST')).toEqual(a);
  });

  it('needs only the contest and its definition, not a compiled contest', () => {
    const d = doc();
    expect(bingoCard(members, { contest: d, bingo: bingoDefinition(d) }, 'seed-1', 'G0TST')).toEqual(bingoCard(members, cc, 'seed-1', 'G0TST'));
  });

  it('refuses a set too small for the card', () => {
    expect(() => bingoCard(members.slice(0, 10), cc, 'seed-1', 'G0TST')).toThrow(/BINGO_SET_TOO_SMALL/);
  });

  const cardsFile = new URL('bingo-2028/cards.expected.json', FIXTURES);
  it.runIf(existsSync(cardsFile))('matches the hand-checked golden cards of the bingo-2028 fixture', () => {
    const preset = JSON.parse(readFileSync(new URL('contests/presets/bingo-2028.json', REPO), 'utf8')) as Contest;
    const seed = readFileSync(new URL('bingo-2028/seed.txt', FIXTURES), 'utf8').trim();
    const golden = JSON.parse(readFileSync(cardsFile, 'utf8')) as Record<string, string[]>;
    const c = compileContest(preset, ref);
    const m = bingoMembers(c);
    for (const [call, card] of Object.entries(golden)) expect(bingoCard(m, c, seed, call), call).toEqual(card);
  });
});

describe('cardLines', () => {
  const card = ['A', 'B', 'C', 'D', CARD_FREE, 'F', 'G', 'H', 'I'];
  it('finds rows, columns and both diagonals; diagonals only when enabled', () => {
    expect(cardLines(card, new Set(['A', 'B', 'C']), 3, true)).toEqual([{ kind: 'row', index: 1 }]);
    expect(cardLines(card, new Set(['B', 'H']), 3, true)).toEqual([{ kind: 'column', index: 2 }]);
    expect(cardLines(card, new Set(['A', 'I']), 3, true)).toEqual([{ kind: 'diagonal', index: 1 }]);
    expect(cardLines(card, new Set(['A', 'I']), 3, false)).toEqual([]);
    expect(cardLines(card, new Set(['C', 'G']), 3, true)).toEqual([{ kind: 'diagonal', index: 2 }]);
    expect(cardLines(card, new Set(card), 3, true)).toHaveLength(8);
  });
});
