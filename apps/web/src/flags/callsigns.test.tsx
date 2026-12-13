/**
 * 028 T022 (US2): a decorative flag beside entrants' callsigns, after the avatar and before the
 * callsign, on the leaderboard, entrant page, results (table, awards, periods, fun awards) and Hall
 * of Fame; none where the API sends no flag; the callsign link's name is unchanged.
 */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';

const signedOut = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) };
const srcs = (el: Element) => [...el.querySelectorAll('img.flag')].map((i) => i.getAttribute('src'));
/** The element classes in order inside `el`: shows the flag sits after the avatar, before the callsign. */
const order = (el: Element) =>
  [...el.querySelectorAll('.avatar, img.flag, a')].map((x) => (x.classList.contains('flag') ? 'flag' : x.classList.contains('avatar') ? 'avatar' : 'link'));

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

const OVERVIEW = {
  id: 'wae-2027',
  title: 'Worked All Europe 2027',
  tagline: null,
  status: 'final',
  startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-12-01T00:00:00Z',
  uploadsCloseAt: '2027-12-05T00:00:00Z',
  rule: 'Members.',
  entrants: 2,
  boards: [{ id: 'overall', title: 'Overall', entrants: 2 }],
};

describe('the leaderboard', () => {
  it('shows the flag between the avatar and the callsign link, and none without one', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/leaderboards/overall');
    const row = (rank: number, callsign: string, flag?: string) => ({
      rank,
      callsign,
      group: null,
      total: 10,
      breakdown: {},
      bonuses: [],
      ...(flag ? { flag } : {}),
    });
    fakeApi({
      ...signedOut,
      'GET /contests/wae-2027/boards/overall': () => ({
        json: {
          board: { id: 'overall', title: 'Overall', breakdown: [] },
          contest: { id: 'wae-2027', title: 'Worked All Europe 2027', status: 'open', groupLabel: null },
          boards: [{ id: 'overall', title: 'Overall' }],
          snapshotWeek: null,
          rows: [row(1, 'GI4OED', 'gb'), row(2, 'M1DST')],
        },
      }),
    });
    render(<App />);
    const table = await screen.findByRole('table', { name: /Worked All Europe 2027: Overall/ });
    const [, first, second] = within(table).getAllByRole('row');
    const cell = first!.querySelector('.league__call')!;
    expect(srcs(cell)).toEqual(['/flags/gb.png']);
    expect(order(cell).slice(0, 3)).toEqual(['avatar', 'flag', 'link']);
    expect(within(first!).getByRole('link', { name: 'GI4OED' })).toBeTruthy();
    expect(srcs(second!)).toEqual([]);
  });
});

describe('the entrant page', () => {
  it('shows the flag in the heading, whose name stays the callsign', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/entrants/G4OED');
    fakeApi({
      ...signedOut,
      'GET /contests/wae-2027/entrants/G4OED': () => ({
        json: {
          callsign: 'G4OED',
          flag: 'gb-eng',
          group: null,
          contest: { id: 'wae-2027', title: 'Worked All Europe 2027' },
          boards: [],
          grid: null,
          map: null,
        },
      }),
    });
    render(<App />);
    const h1 = await screen.findByRole('heading', { name: 'G4OED', level: 1 });
    expect(srcs(h1)).toEqual(['/flags/gb-eng.png']);
  });
});

describe('the results', () => {
  const rev = { number: 1, kind: 'final', publishedAt: '2027-12-19T19:00:00Z', note: null };
  const results = {
    contest: { id: 'wae-2027', title: 'Worked All Europe 2027', status: 'final' },
    revision: rev,
    revisions: [rev],
    awards: [
      {
        id: 'winner',
        title: 'Overall Winner',
        board: 'overall',
        segment: null,
        places: [
          {
            place: 1,
            shared: true,
            winners: [
              { callsign: 'G4OED', flag: 'gb-eng', score: 214, certificate: 'ABCDEFGHJKMN' },
              { callsign: 'M1DST', score: 214, certificate: null },
            ],
          },
        ],
      },
    ],
    boards: [{ id: 'overall', title: 'Overall', segment: null, entrants: 2 }],
    segments: [{ id: 'q1', title: 'First quarter', winners: [{ award: 'Q1 Winner', callsign: 'GM4ABC', flag: 'gb-sct' }] }],
    adjustments: [],
    funAwards: [
      { kind: 'grinder', label: 'THE GRINDER', winners: [{ callsign: 'GW4XYZ', flag: 'gb-wls', certificate: null }], figure: '5 QSOs', joint: false },
    ],
  };
  const table = {
    board: { id: 'overall', title: 'Overall', breakdown: [] },
    revision: 1,
    rows: [
      { rank: 1, callsign: 'G4OED', flag: 'gb-eng', group: null, total: 214, breakdown: {}, adjustment: 0, bonuses: [] },
      { rank: 2, callsign: 'M1DST', group: null, total: 200, breakdown: {}, adjustment: 0, bonuses: [] },
    ],
  };

  it('flags the final table, award, period and fun-award winners', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/results');
    fakeApi({
      ...signedOut,
      'GET /contests/wae-2027': () => ({ json: OVERVIEW }),
      'GET /contests/wae-2027/results': () => ({ json: results }),
      'GET /contests/wae-2027/results/boards/overall': () => ({ json: table }),
    });
    render(<App />);
    const t = await screen.findByRole('table', { name: 'Worked All Europe 2027: Overall final table' });
    const [, first, second] = within(t).getAllByRole('row');
    expect(order(first!.querySelector('.results__call')!).slice(0, 3)).toEqual(['avatar', 'flag', 'link']);
    expect(srcs(second!)).toEqual([]);
    const awards = screen.getByRole('region', { name: 'Awards' });
    expect(srcs(awards)).toEqual(['/flags/gb-eng.png']);
    expect(within(awards).getByRole('link', { name: 'G4OED' })).toBeTruthy();
    expect(srcs(screen.getByRole('region', { name: 'Period winners' }))).toEqual(['/flags/gb-sct.png']);
    // A fun award's winners are one per line (owner, 2026-12-13).
    expect(screen.getByText('GW4XYZ').closest('li')!.querySelector('img.flag')!.getAttribute('src')).toBe('/flags/gb-wls.png');
  });
});

describe('the Hall of Fame', () => {
  it("flags this site's winners, not the archive's", async () => {
    window.history.replaceState(null, '', '/hall-of-fame');
    fakeApi({
      ...signedOut,
      'GET /hall-of-fame': () => ({
        json: {
          years: [
            {
              year: 2027,
              schemes: [
                {
                  kind: 'site',
                  id: 'wae-2027',
                  title: 'Worked All Europe 2027',
                  status: 'Final',
                  winners: [{ table: 'Overall Winner', callsigns: ['G4OED', 'M1DST'], flags: ['gb-eng', null] }],
                },
                { kind: 'archive', id: 'wac-2015', title: 'Worked All Countries 2015', winners: [{ table: '100W', callsigns: ['G0ZAA'] }] },
              ],
            },
          ],
        },
      }),
    });
    render(<App />);
    const winner = await screen.findByRole('link', { name: 'G4OED on QRZ.com (opens in a new tab)' });
    expect(srcs(winner.closest('li')!)).toEqual(['/flags/gb-eng.png']);
    expect(srcs(screen.getByRole('link', { name: 'G0ZAA on QRZ.com (opens in a new tab)' }).closest('li')!)).toEqual([]);
  });
});
