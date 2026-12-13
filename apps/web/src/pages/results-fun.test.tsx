/** 026 T026 (US4; FR-011): the Results tab's "Fun awards" section after the official results. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';

const signedOut = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) };
const OVERVIEW = {
  id: 'scrabble-2026',
  title: 'Scrabble 2026',
  tagline: null,
  status: 'final',
  startsAt: '2026-01-01T00:00:00Z',
  endsAt: '2027-01-01T00:00:00Z',
  uploadsCloseAt: '2027-01-05T00:00:00Z',
  rule: 'Members.',
  entrants: 21,
  boards: [{ id: 'overall', title: 'Overall', entrants: 21 }],
};
const rev = { number: 1, kind: 'final', publishedAt: '2027-01-10T19:00:00Z', note: null };
const FUN = [
  { kind: 'grinder', label: 'THE GRINDER', winners: [{ callsign: 'M0IEP', certificate: 'CDEFGHJKMNPQ' }], figure: '18,534 QSOs', joint: false },
  {
    kind: 'mode-master',
    label: 'MODE MASTER',
    winners: [
      { callsign: 'M0KYB', certificate: 'DEFGHJKMNPQR' },
      { callsign: 'M0PBZ', certificate: 'EFGHJKMNPQRS' },
    ],
    figure: '7 modes',
    joint: true,
  },
];
const RESULTS = (funAwards: unknown[]) => ({
  contest: { id: 'scrabble-2026', title: 'Scrabble 2026', status: 'final' },
  revision: rev,
  revisions: [rev],
  awards: [
    {
      id: 'winner',
      title: 'Overall Winner',
      board: 'overall',
      segment: null,
      places: [{ place: 1, shared: false, winners: [{ callsign: 'M0IEP', score: 9000, certificate: 'ABCDEFGHJKMN' }] }],
    },
  ],
  boards: [{ id: 'overall', title: 'Overall', segment: null, entrants: 21 }],
  segments: [],
  adjustments: [],
  funAwards,
});
const TABLE = { board: { id: 'overall', title: 'Overall', breakdown: [] }, revision: 1, rows: [] };

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

const show = (funAwards: unknown[]) => {
  window.history.replaceState(null, '', '/contests/scrabble-2026/results');
  fakeApi({
    ...signedOut,
    'GET /contests/scrabble-2026': () => ({ json: OVERVIEW }),
    'GET /contests/scrabble-2026/results': () => ({ json: RESULTS(funAwards) }),
    'GET /contests/scrabble-2026/results/boards/overall': () => ({ json: TABLE }),
  });
  render(<App />);
};

describe('Fun awards on the Results tab', () => {
  it('comes after the official results, one card per award, each winner linking to the certificate', async () => {
    show(FUN);
    const fun = await screen.findByRole('region', { name: 'Fun awards' });
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf('Fun awards')).toBeGreaterThan(headings.indexOf('Adjustments'));
    expect(within(fun).getByText('Unofficial: for fun; these don’t affect the results.')).toBeTruthy();
    const cards = [...fun.querySelectorAll<HTMLElement>('li.fun-card')];
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByRole('heading', { name: 'THE GRINDER' })).toBeTruthy();
    expect(within(cards[0]!).getByRole('link', { name: 'M0IEP' }).getAttribute('href')).toBe('/certificates/CDEFGHJKMNPQ');
    expect(cards[0]!.querySelector('.fun-card__figure')?.textContent).toBe('18,534 QSOs');
    // Joint winners, one per line.
    expect([...cards[1]!.querySelectorAll('.fun-card__callsign > li')].map((li) => li.textContent)).toEqual(['M0KYB', 'M0PBZ']);
    expect(within(cards[1]!).getByText('Joint winners')).toBeTruthy();
    expect(within(fun).getByRole('link', { name: 'Print all fun certificates' }).getAttribute('href')).toBe('/contests/scrabble-2026/fun-certificates');
  });

  it('draws each award its own picture, hidden from screen readers, and picks out the figure (owner, 2026-12-13)', async () => {
    show([
      ...FUN,
      {
        kind: 'never-off-air',
        label: 'NEVER OFF AIR',
        winners: [{ callsign: 'G4ZAM', certificate: null }],
        figure: 'QSOs on 304 different days',
        joint: false,
      },
      { kind: 'brand-new', label: 'NEW ONE', winners: [{ callsign: 'G4ZAM', certificate: null }], figure: 'Top of the class', joint: false },
    ]);
    const fun = await screen.findByRole('region', { name: 'Fun awards' });
    const cards = [...fun.querySelectorAll<HTMLElement>('li.fun-card')];
    const icon = (c: HTMLElement) => c.querySelector('.fun-card__icon');
    expect(cards.map((c) => icon(c)?.getAttribute('data-kind'))).toEqual(['grinder', 'mode-master', 'never-off-air', 'star']);
    for (const c of cards) {
      expect(icon(c)?.getAttribute('aria-hidden')).toBe('true');
      expect(c.querySelector('.fun-card__waves')?.getAttribute('aria-hidden')).toBe('true');
      expect(c.querySelector('[style]')).toBeNull();
    }
    expect(cards[0]!.querySelector('.fun-card__number')?.textContent).toBe('18,534');
    expect(cards[2]!.querySelector('.fun-card__number')?.textContent).toBe('304');
    expect(cards[2]!.querySelector('.fun-card__figure')?.textContent).toBe('QSOs on 304 different days');
    expect(cards[3]!.querySelector('.fun-card__number')).toBeNull();
  });

  it('is absent when no fun awards were given', async () => {
    show([]);
    await screen.findByRole('region', { name: 'Awards' });
    expect(screen.queryByRole('region', { name: 'Fun awards' })).toBeNull();
  });
});
