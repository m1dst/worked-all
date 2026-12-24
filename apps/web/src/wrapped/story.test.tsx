/** 029 T018 (US1, contracts/ui.md): the story player and the member's page. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';
import { cardsFor } from './cards.js';
import { Player } from './Player.js';
import type { MemberYear } from '@worked-all/rules-engine';

const MEMBER: MemberYear = {
  v: 1,
  callsign: 'G4OED',
  contacts: 1234,
  big: { lastYear: 1000, percentile: 70 },
  rhythm: { months: [10, 20, 300, 40, 50, 60, 70, 80, 90, 100, 200, 214], top: 3 },
  personality: { id: 'all-rounder' },
  lines: { big: "That's one every 7 hours.", rhythm: 'March was your busiest month, with 300 contacts.' },
};
const DATA = { year: 2026, period: { from: 1767225600, to: 1798761600 }, club: { name: 'Test Club' }, avatar: null };

function reducedMotion(on: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
}

function player(member: MemberYear = MEMBER) {
  const cards = cardsFor(member, DATA);
  render(<Player label="G4OED's 2026 on the air" cards={cards} />);
  return cards;
}
const heading = () => screen.getByRole('region', { name: "G4OED's 2026 on the air" }).querySelector('h2')!;

describe('the story player', () => {
  beforeEach(() => reducedMotion(false));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows the cards in order, one at a time, with "Card n of m" and a hidden progress bar', () => {
    const cards = player();
    expect(cards.map((c) => c.id)).toEqual(['hello', 'big', 'rhythm', 'personality', 'summary']);
    expect(heading().textContent).toContain('G4OED');
    expect(screen.getByText(`Card 1 of ${cards.length}`)).toBeTruthy();
    expect(document.querySelector('.wrap-progress')!.getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelectorAll('.wrap-progress > span')).toHaveLength(cards.length);
  });

  it('Next, Back, the arrow keys, Home and End move between cards, and focus goes to the heading', () => {
    player();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Card 2 of 5')).toBeTruthy();
    expect(document.activeElement).toBe(heading());
    expect(heading().textContent).toContain('contacts');
    fireEvent.keyDown(heading(), { key: 'ArrowRight' });
    expect(screen.getByText('Card 3 of 5')).toBeTruthy();
    fireEvent.keyDown(heading(), { key: 'ArrowLeft' });
    expect(screen.getByText('Card 2 of 5')).toBeTruthy();
    fireEvent.keyDown(heading(), { key: 'End' });
    expect(screen.getByText('Card 5 of 5')).toBeTruthy();
    fireEvent.keyDown(heading(), { key: 'Home' });
    expect(screen.getByText('Card 1 of 5')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Card 1 of 5')).toBeTruthy();
  });

  it('the arrow keys work before anything in the player has focus, but not while typing in a field', () => {
    player();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(screen.getByText('Card 2 of 5')).toBeTruthy();
    const field = document.body.appendChild(document.createElement('input'));
    fireEvent.keyDown(field, { key: 'ArrowRight' });
    expect(screen.getByText('Card 2 of 5')).toBeTruthy();
    field.remove();
  });

  it('the left and right halves of the card act as Back and Next', () => {
    player();
    fireEvent.click(document.querySelector('.wrap-half--next')!);
    expect(screen.getByText('Card 2 of 5')).toBeTruthy();
    fireEvent.click(document.querySelector('.wrap-half--back')!);
    expect(screen.getByText('Card 1 of 5')).toBeTruthy();
  });

  it('a swipe moves forward or back', () => {
    player();
    const area = () => document.querySelector('.wrap-card')!;
    fireEvent.pointerDown(area(), { clientX: 300, clientY: 100 });
    fireEvent.pointerUp(area(), { clientX: 100, clientY: 110 });
    expect(screen.getByText('Card 2 of 5')).toBeTruthy();
    fireEvent.pointerDown(area(), { clientX: 100, clientY: 100 });
    fireEvent.pointerUp(area(), { clientX: 300, clientY: 90 });
    expect(screen.getByText('Card 1 of 5')).toBeTruthy();
  });

  it('never moves on by itself until Play; Play advances every 6 s; any other control pauses', () => {
    vi.useFakeTimers();
    player();
    act(() => void vi.advanceTimersByTime(30_000));
    expect(screen.getByText('Card 1 of 5')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    act(() => void vi.advanceTimersByTime(6_000));
    expect(screen.getByText('Card 2 of 5')).toBeTruthy();
    act(() => void vi.advanceTimersByTime(6_000));
    expect(screen.getByText('Card 3 of 5')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
    act(() => void vi.advanceTimersByTime(12_000));
    expect(screen.getByText('Card 2 of 5')).toBeTruthy();
  });

  it('Play stops at the end', () => {
    vi.useFakeTimers();
    player();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    for (let i = 0; i < 6; i++) act(() => void vi.advanceTimersByTime(6_000));
    expect(screen.getByText('Card 5 of 5')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  });

  it('the rhythm chart has a text version', () => {
    player();
    fireEvent.keyDown(heading(), { key: 'ArrowRight' });
    fireEvent.keyDown(heading(), { key: 'ArrowRight' });
    const table = screen.getByRole('table', { name: 'Contacts per month' });
    expect(table.textContent).toContain('March');
    expect(table.textContent).toContain('300');
  });

  it('a missing block leaves its card out', () => {
    const cards = cardsFor({ ...MEMBER, contacts: 0, rhythm: { months: new Array(12).fill(0), top: 1 } }, DATA);
    expect(cards.map((c) => c.id)).not.toContain('rhythm');
  });

  it('fewer than 10 contacts shows the short version', () => {
    const cards = player({
      ...MEMBER,
      contacts: 7,
      short: true,
      world: { countries: 3, continents: ['EU'], allContinents: false, zones: 1, top: [], points: [] },
    });
    expect(cards.map((c) => c.id)).toEqual(['hello', 'short']);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('region').textContent).toContain('A quiet year, but you were there: 7 contacts, 3 countries');
  });

  it('counts up with motion, and with reduced motion shows the final figure at once and adds no animation', () => {
    reducedMotion(true);
    player();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('region').textContent).toContain('1,234');
    expect(document.querySelector('.wrap--animate')).toBeNull();
  });

  it('with motion, the player carries the animation class', () => {
    player();
    expect(document.querySelector('.wrap--animate')).not.toBeNull();
  });
});

describe('the member page', () => {
  beforeEach(() => reducedMotion(true));
  afterEach(() => vi.unstubAllGlobals());
  const base = {
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
  };

  it('plays the story from /wrapped/:year/:callsign', async () => {
    fakeApi({ ...base, 'GET /wrapped/2026/G4OED': () => ({ json: { status: 'ok', member: MEMBER, ...DATA } }) });
    window.history.pushState(null, '', '/wrapped/2026/G4OED');
    render(<App />);
    expect(await screen.findByRole('region', { name: "G4OED's 2026 on the air" })).toBeTruthy();
  });

  it('says so when it is private, or there is nothing to see', async () => {
    // A visitor: the owner signed in would watch their own private story (link.test.tsx).
    fakeApi({
      ...base,
      'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
      'GET /wrapped/2026/G4OED': () => ({ json: { status: 'private', year: 2026, callsign: 'G4OED' } }),
    });
    window.history.pushState(null, '', '/wrapped/2026/G4OED');
    render(<App />);
    expect(await screen.findByRole('heading', { name: "This one's private" })).toBeTruthy();
  });

  it('nothing to see', async () => {
    fakeApi({ ...base, 'GET /wrapped/2026/G4ZZZ': () => ({ json: { status: 'none', year: 2026 } }) });
    window.history.pushState(null, '', '/wrapped/2026/G4ZZZ');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Nothing to see here' })).toBeTruthy();
  });

  it("an alias link moves to the registered callsign's address", async () => {
    fakeApi({
      ...base,
      'GET /wrapped/2026/M0OED': () => ({ json: { status: 'redirect', callsign: 'G4OED' } }),
      'GET /wrapped/2026/G4OED': () => ({ json: { status: 'ok', member: MEMBER, ...DATA } }),
    });
    window.history.pushState(null, '', '/wrapped/2026/M0OED');
    render(<App />);
    expect(await screen.findByRole('region', { name: "G4OED's 2026 on the air" })).toBeTruthy();
    expect(window.location.pathname).toBe('/wrapped/2026/G4OED');
  });
});
