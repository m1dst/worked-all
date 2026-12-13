/** 007 T036 (US4): the Results tab, the Hall of Fame's site winners and the home page's winners. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi } from '../test-api.js';

const signedOut = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) };
const OVERVIEW = {
  id: 'wae-2027',
  title: 'Worked All Europe 2027',
  tagline: null,
  status: 'final',
  startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-12-01T00:00:00Z',
  uploadsCloseAt: '2027-12-05T00:00:00Z',
  rule: 'Members.',
  entrants: 3,
  boards: [
    { id: 'overall', title: 'Overall', entrants: 3 },
    { id: 'swindon', title: 'Swindon', entrants: 2 },
  ],
};
const rev = (number: number, kind: 'final' | 'correction', note: string | null) => ({ number, kind, publishedAt: `2027-12-${18 + number}T19:00:00Z`, note });
const RESULTS = {
  contest: { id: 'wae-2027', title: 'Worked All Europe 2027', status: 'final' },
  revision: rev(2, 'correction', 'Appeal upheld for G4XYZ.'),
  revisions: [rev(1, 'final', null), rev(2, 'correction', 'Appeal upheld for G4XYZ.')],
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
            { callsign: 'G4OED', score: 214, certificate: 'ABCDEFGHJKMN' },
            { callsign: 'M1DST', score: 214, certificate: 'BCDEFGHJKMNP' },
          ],
        },
      ],
    },
    { id: 'andover-winner', title: 'Andover Club Winner', board: 'andover', segment: null, places: [{ place: 1, shared: false, winners: [] }] },
  ],
  boards: [
    { id: 'overall', title: 'Overall', segment: null, entrants: 3 },
    { id: 'swindon', title: 'Swindon', segment: null, entrants: 2 },
  ],
  segments: [],
  adjustments: [{ callsign: 'G4XYZ', board: 'overall', kind: 'points', effect: '+9 points', reason: 'Appeal', revision: 2 }],
};
const TABLE = (board: string) => ({
  board: { id: board, title: board === 'overall' ? 'Overall' : 'Swindon', breakdown: [{ key: 'VOICE', label: 'Voice' }] },
  revision: 2,
  rows: [
    { rank: 1, callsign: 'G4OED', group: 'SWINDON', total: 214, breakdown: { VOICE: 100 }, adjustment: 0, bonuses: [] },
    { rank: 3, callsign: 'G4XYZ', group: null, total: 120, breakdown: { VOICE: 60 }, adjustment: 9, bonuses: [] },
  ],
});

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

const routes = {
  ...signedOut,
  'GET /contests/wae-2027': () => ({ json: OVERVIEW }),
  'GET /contests/wae-2027/results': () => ({ json: RESULTS }),
  'GET /contests/wae-2027/results/revisions/1': () => ({ json: { ...RESULTS, revision: rev(1, 'final', null), adjustments: [] } }),
  'GET /contests/wae-2027/results/boards/overall': () => ({ json: TABLE('overall') }),
  'GET /contests/wae-2027/results/boards/swindon': () => ({ json: TABLE('swindon') }),
};

describe('Results tab', () => {
  it('shows the revision line, podiums with shared places and "Not awarded", the final table and adjustments', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/results');
    fakeApi(routes);
    render(<App />);
    expect(await screen.findByText('Revision 2, corrected 20 December 2027: Appeal upheld for G4XYZ.')).toBeTruthy();
    const tabs = screen.getByRole('navigation', { name: 'Contest' });
    expect(within(tabs).getByRole('link', { name: 'Results' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Revision 1 (19 December 2027)' }).getAttribute('href')).toBe('/contests/wae-2027/results/revisions/1');
    const awards = screen.getByRole('region', { name: 'Awards' });
    expect(within(awards).getByText('Shared')).toBeTruthy();
    expect(within(awards).getAllByText('1st').length).toBeGreaterThan(0);
    expect(within(awards).getByRole('link', { name: 'G4OED' }).getAttribute('href')).toBe('/certificates/ABCDEFGHJKMN');
    expect(within(awards).getByText(/Not awarded/)).toBeTruthy();
    const table = await screen.findByRole('table', { name: 'Worked All Europe 2027: Overall final table' });
    expect(within(table).getByRole('columnheader', { name: 'Adjustment' })).toBeTruthy();
    expect(within(table).getByText('+9')).toBeTruthy();
    const adj = screen.getByRole('table', { name: "Judges' adjustments" });
    expect(within(adj).getByText('+9 points')).toBeTruthy();
    expect(within(adj).getByText('Appeal')).toBeTruthy();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Table' }), 'swindon');
    expect(await screen.findByRole('table', { name: 'Worked All Europe 2027: Swindon final table' })).toBeTruthy();
  });

  it('lists period winners only for periods without an award card of their own (owner, 2026-12-13)', async () => {
    const withPeriods = (cards: string[]) => ({
      ...RESULTS,
      awards: [
        ...RESULTS.awards,
        ...cards.map((seg) => ({ id: `${seg}-winner`, title: `${seg} winner`, board: seg, segment: seg, places: [{ place: 1, shared: false, winners: [] }] })),
      ],
      segments: ['jan', 'feb'].map((id) => ({ id, title: id, winners: [{ award: `${id} winner`, callsign: 'G4OED', flag: null }] })),
    });
    window.history.replaceState(null, '', '/contests/wae-2027/results');
    fakeApi({ ...routes, 'GET /contests/wae-2027/results': () => ({ json: withPeriods(['jan', 'feb']) }) });
    const { unmount } = render(<App />);
    await screen.findByRole('region', { name: 'Awards' });
    expect(screen.queryByRole('region', { name: 'Period winners' })).toBeNull();
    unmount();

    fakeApi({ ...routes, 'GET /contests/wae-2027/results': () => ({ json: withPeriods(['jan']) }) });
    render(<App />);
    const periods = await screen.findByRole('region', { name: 'Period winners' });
    expect(
      within(periods)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['feb: G4OED (feb winner)']);
  });

  it('an earlier revision says so and links the current results', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/results/revisions/1');
    fakeApi(routes);
    render(<App />);
    expect(await screen.findByText(/This is revision 1; the current results are/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'revision 2' }).getAttribute('href')).toBe('/contests/wae-2027/results');
    expect(screen.getByText('The judges made no adjustments.')).toBeTruthy();
  });

  it('before final it says why there are no results', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/results');
    fakeApi({
      ...routes,
      'GET /contests/wae-2027': () => ({ json: { ...OVERVIEW, status: 'judging' } }),
      'GET /contests/wae-2027/results': () =>
        apiError(404, 'RESULTS_NOT_PUBLISHED', 'Not yet.', { status: 'judging', uploadsCloseAt: '2027-12-05T00:00:00.000Z' }),
    });
    const { unmount } = render(<App />);
    expect(await screen.findByText('Uploads have closed and the results are being prepared.')).toBeTruthy();
    unmount();
    fakeApi({
      ...routes,
      'GET /contests/wae-2027': () => ({ json: { ...OVERVIEW, status: 'open' } }),
      'GET /contests/wae-2027/results': () =>
        apiError(404, 'RESULTS_NOT_PUBLISHED', 'Not yet.', { status: 'open', uploadsCloseAt: '2027-12-05T00:00:00.000Z' }),
    });
    render(<App />);
    expect(await screen.findByText('Uploads close on 5 December 2027. The results are published after judging.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Awards' })).toBeNull();
  });
});

describe('winners elsewhere', () => {
  it('the Hall of Fame lists a final site contest’s winners with a link to the results', async () => {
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
                  winners: [{ table: 'Overall Winner', callsigns: ['G4OED'] }],
                },
              ],
            },
          ],
        },
      }),
    });
    render(<App />);
    const winner = await screen.findByRole('link', { name: 'G4OED on QRZ.com (opens in a new tab)' });
    expect(winner.closest('li')!.textContent).toBe(' Overall Winner: G4OED');
    expect(screen.getByRole('link', { name: 'Full results' }).getAttribute('href')).toBe('/contests/wae-2027/results');
  });

  it('the home page announces recent winners', async () => {
    window.history.replaceState(null, '', '/');
    fakeApi({
      ...signedOut,
      'GET /home': () => ({
        json: {
          contests: [],
          activity: [],
          winners: [
            {
              id: 'wae-2027',
              title: 'Worked All Europe 2027',
              publishedAt: '2027-12-19T19:00:00Z',
              awards: [{ title: 'Overall Winner', callsigns: ['G4OED', 'M1DST'] }],
            },
          ],
        },
      }),
    });
    render(<App />);
    const section = await screen.findByRole('region', { name: 'Winners announced' });
    expect(within(section).getByRole('link', { name: 'Worked All Europe 2027' }).getAttribute('href')).toBe('/contests/wae-2027/results');
    // The Hall of Fame's card: the cup, the award's name and each winner linking to QRZ.com.
    const item = within(section)
      .getByText(/Overall Winner:/)
      .closest('li')!;
    expect(within(item).getByRole('link', { name: 'G4OED on QRZ.com (opens in a new tab)' })).toBeTruthy();
    expect(within(item).getByRole('link', { name: 'M1DST on QRZ.com (opens in a new tab)' })).toBeTruthy();
    expect(within(section).getByRole('link', { name: 'Full results' }).getAttribute('href')).toBe('/contests/wae-2027/results');
  });
});
