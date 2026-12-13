/** 033 T011 (US2, contracts/ui.md "Transitions"): each card arrives with its transition; the leaving one fades as an inert ghost. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MemberYear } from '@worked-all/rules-engine';
import { RouterProvider } from '@sdarc/radio-kit/web';
import { cardsFor } from './cards.js';
import { transitionFor } from './motion.js';
import { PLAY_MS, Player } from './Player.js';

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
const IDS = cardsFor(MEMBER, DATA).map((c) => c.id); // hello, big, rhythm, personality, summary

function motion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
}
function show() {
  render(
    <RouterProvider>
      <Player label="The story" cards={cardsFor(MEMBER, DATA)} />
    </RouterProvider>,
  );
  return screen.getByRole('region', { name: 'The story' });
}
const card = (root: HTMLElement) => root.querySelector<HTMLElement>('.wrap-card:not(.wrap-ghost)')!;
const ghosts = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.wrap-ghost')];
const key = (k: string) => fireEvent.keyDown(document.body, { key: k });

describe('transitions between cards', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('the arriving card carries its transition and direction', () => {
    motion(false);
    const root = show();
    key('ArrowRight');
    expect(card(root).getAttribute('data-card')).toBe('big');
    expect(card(root).getAttribute('data-transition')).toBe(transitionFor('big'));
    expect(card(root).getAttribute('data-direction')).toBe('forward');
    key('ArrowRight');
    key('ArrowLeft');
    expect(card(root).getAttribute('data-card')).toBe('big');
    expect(card(root).getAttribute('data-direction')).toBe('back');
  });

  it('the first card simply appears: no ghost, no transition', () => {
    motion(false);
    const root = show();
    expect(ghosts(root)).toHaveLength(0);
    expect(card(root).hasAttribute('data-transition')).toBe(false);
  });

  it('the leaving card stays as an inert, hidden ghost, without a focusable heading', () => {
    motion(false);
    const root = show();
    key('ArrowRight');
    const [g] = ghosts(root);
    expect(g).toBeDefined();
    expect(g!.getAttribute('data-card')).toBe('hello');
    expect(g!.getAttribute('aria-hidden')).toBe('true');
    expect(g!.hasAttribute('inert')).toBe(true);
    expect(g!.querySelector('[tabindex]')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
  });

  it('the ghost goes when its animation ends', () => {
    motion(false);
    const root = show();
    key('ArrowRight');
    fireEvent.animationEnd(ghosts(root)[0]!);
    expect(ghosts(root)).toHaveLength(0);
  });

  it('the ghost goes after 700 ms at most', () => {
    vi.useFakeTimers();
    motion(false);
    const root = show();
    key('ArrowRight');
    expect(ghosts(root)).toHaveLength(1);
    act(() => vi.advanceTimersByTime(700));
    expect(ghosts(root)).toHaveLength(0);
  });

  it('an animation inside the ghost does not remove it early', () => {
    motion(false);
    const root = show();
    key('ArrowRight');
    const inner = ghosts(root)[0]!.querySelector('.wrap-card-content')!;
    fireEvent.animationEnd(inner);
    expect(ghosts(root)).toHaveLength(1);
  });

  it('quick moves never queue: one ghost, the card just left, and every card shown in turn', () => {
    motion(false);
    const root = show();
    const seen: string[] = [card(root).getAttribute('data-card')!];
    for (let i = 1; i < IDS.length; i++) {
      key('ArrowRight');
      seen.push(card(root).getAttribute('data-card')!);
      expect(ghosts(root).map((g) => g.getAttribute('data-card'))).toEqual([IDS[i - 1]]);
      expect(document.activeElement).toBe(card(root).querySelector('h2'));
    }
    expect(seen).toEqual(IDS);
  });

  it('a swipe to the left moves forward', () => {
    motion(false);
    const root = show();
    fireEvent.pointerDown(card(root), { clientX: 300, clientY: 100 });
    fireEvent.pointerUp(card(root), { clientX: 100, clientY: 110 });
    expect(card(root).getAttribute('data-direction')).toBe('forward');
  });

  it('Play moves forward with transitions', () => {
    vi.useFakeTimers();
    motion(false);
    const root = show();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    act(() => vi.advanceTimersByTime(PLAY_MS));
    expect(card(root).getAttribute('data-card')).toBe('big');
    expect(card(root).getAttribute('data-direction')).toBe('forward');
  });

  it('with reduced motion: no ghost and no transition', () => {
    motion(true);
    const root = show();
    key('ArrowRight');
    expect(ghosts(root)).toHaveLength(0);
    expect(card(root).hasAttribute('data-transition')).toBe(false);
  });
});
