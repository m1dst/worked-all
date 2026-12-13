/** 033 T006 (US1, contracts/ui.md "Motion switch", "Finale"): the finale plays once; reduced motion stills everything. */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClubYear, MemberYear } from '@worked-all/rules-engine';
import { RouterProvider } from '@sdarc/radio-kit/web';
import { cardsFor } from './cards.js';
import { clubCards } from './Club.js';
import { Player, type Card } from './Player.js';

const MEMBER: MemberYear = {
  v: 1,
  callsign: 'G4TST',
  contacts: 1234,
  big: { lastYear: 1000, percentile: 70 },
  rhythm: { months: [10, 20, 300, 40, 50, 60, 70, 80, 90, 100, 200, 214], top: 3 },
  personality: { id: 'all-rounder' },
  lines: {},
};
const DATA = { year: 2026, period: { from: 1767225600, to: 1798761600 }, club: { name: 'Test Club' }, avatar: null };
const CLUB: ClubYear = {
  v: 1,
  contacts: 5000,
  members: 3,
  countries: 2,
  points: [
    ['F', 46, 2],
    ['JA', 36, 138],
  ],
  bands: [['20m', 5000]],
  modes: { cw: 1000, phone: 3000, digital: 1000, other: 0 },
  topMonth: 3,
  publicMembers: ['G4TST', 'M0TST'],
};

function motion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
}

function show(cards: Card[]) {
  render(
    <RouterProvider>
      <Player label="The story" cards={cards} />
    </RouterProvider>,
  );
  return screen.getByRole('region', { name: 'The story' });
}
const card = (root: HTMLElement) => root.querySelector('.wrap-card:not(.wrap-ghost)')!;
const key = (k: string) => fireEvent.keyDown(document.body, { key: k });

describe('the finale and the motion switch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('animates only without reduced motion', () => {
    motion(false);
    expect(show(cardsFor(MEMBER, DATA)).classList.contains('wrap--animate')).toBe(true);
  });

  it('plays the summary’s finale the first time only', () => {
    motion(false);
    const root = show(cardsFor(MEMBER, DATA));
    key('End');
    expect(card(root).getAttribute('data-card')).toBe('summary');
    expect(card(root).classList.contains('wrap-card--finale')).toBe(true);
    key('ArrowLeft');
    expect(card(root).classList.contains('wrap-card--finale')).toBe(false);
    key('ArrowRight');
    expect(card(root).getAttribute('data-card')).toBe('summary');
    expect(card(root).classList.contains('wrap-card--finale')).toBe(false);
  });

  it('plays the club members card’s finale too', () => {
    motion(false);
    const root = show(clubCards(CLUB, 2026, 'Test Club'));
    key('End');
    expect(card(root).getAttribute('data-card')).toBe('members');
    expect(card(root).classList.contains('wrap-card--finale')).toBe(true);
  });

  it('with reduced motion: no animate class, no finale, the figure at once', () => {
    motion(true);
    const root = show(cardsFor(MEMBER, DATA));
    expect(root.classList.contains('wrap--animate')).toBe(false);
    key('ArrowRight');
    expect(card(root).textContent).toContain('1,234');
    key('End');
    expect(card(root).classList.contains('wrap-card--finale')).toBe(false);
    expect(root.querySelector('.wrap-burst')).toBeNull();
  });
});
