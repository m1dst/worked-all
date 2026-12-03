/// <reference types="vite/client" />
/**
 * 011 T013 (SC-002): Bingo cards for 1,000 callsigns from one seed are identical in every runtime
 * this file runs in (Node, workerd, jsdom). Each runtime checks the same pinned digest, so a
 * difference anywhere fails somewhere.
 */
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { describe, expect, it } from 'vitest';
import { bingoCard, bingoMembers, CARD_FREE, compileContest, validateContest, type Contest } from '../../src/index.js';

const cty = Object.values(
  import.meta.glob('../../../../contests/presets/__fixtures__/_shared/cty-test.dat', { eager: true, query: '?raw', import: 'default' }) as Record<
    string,
    string
  >,
)[0]!;
const core = Object.values(
  import.meta.glob('../../../../contests/presets/__fixtures__/wae-core/contest.json', { eager: true, import: 'default' }) as Record<string, Contest>,
)[0]!;

/** FNV-1a over the cards' text: a small, platform-neutral digest. */
function digest(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

describe('Bingo cards are the same in every runtime (SC-002)', () => {
  it('1,000 cards from one seed: distinct targets each, one pinned digest', () => {
    const table = parseCountryFile(cty, { source: 'cty-test.dat' });
    const r = validateContest({
      ...core,
      entity: { of: 'prefixInitial', label: 'prefix initial', validSet: { builtin: 'prefixInitials' } },
      countOncePer: ['entity'],
      aggregate: { kind: 'bingo' },
      leaderboards: [{ id: 'overall', title: 'Overall' }],
      awards: [],
      bingo: { size: 5, freeCentre: true, diagonals: true, points: { square: 1, line: 5, fullHouse: 25 } },
    });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    const cc = compileContest(r.contest, { countryTable: table, countryVersion: 'test', lists: {} });
    const members = bingoMembers(cc);
    const cards: string[] = [];
    for (let i = 0; i < 1000; i++) {
      const call = `G${i % 10}T${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + ((i * 7) % 26))}${i}`;
      const card = bingoCard(members, cc, '0123456789abcdef0123456789abcdef', call);
      expect(new Set(card.filter((t) => t !== CARD_FREE)).size).toBe(24);
      cards.push(card.join(','));
    }
    expect(digest(cards.join('\n'))).toBe(PINNED);
  });
});

// Computed once in Node and pinned: workerd and jsdom must agree with it.
const PINNED = '25fe5a2f';
