/** 006 T012 (US1): the leaderboard page, with a fake API. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';

const signedOut = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) };
const view = (rows: unknown[], board = 'overall') => ({
  board: {
    id: board,
    title: board === 'overall' ? 'Overall' : 'Swindon',
    breakdown: [
      { key: 'VOICE', label: 'Voice' },
      { key: 'CW', label: 'CW' },
    ],
  },
  contest: { id: 'wae-2027', title: 'Worked All Europe 2027', status: 'open', groupLabel: 'Club' },
  boards: [
    { id: 'overall', title: 'Overall' },
    { id: 'swindon', title: 'Swindon' },
  ],
  snapshotWeek: '2027-W09',
  rows,
});
const row = (rank: number, callsign: string, total: number, movement?: unknown, group: string | null = 'SWINDON') => ({
  rank,
  callsign,
  group,
  total,
  breakdown: { VOICE: total - 2, CW: 2 },
  bonuses: [],
  ...(movement ? { movement } : {}),
});
const ROWS = [
  row(1, 'G4OED', 30, { kind: 'up', by: 2 }),
  row(1, 'M1DST', 30, { kind: 'same' }),
  row(3, 'G4AND', 12, { kind: 'down', by: 1 }),
  row(4, 'G4NEW', 5, { kind: 'new' }),
];

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/contests/wae-2027/leaderboards/overall');
});
afterEach(() => vi.unstubAllGlobals());

describe('Leaderboard', () => {
  it("lists an entrant's bonus awards in words, such as the places activated (016 T026)", async () => {
    const withBonus = { ...row(1, 'G0TST', 15), bonuses: [{ label: 'Places activated: 2', points: 10 }] };
    fakeApi({ ...signedOut, 'GET /contests/wae-2027/boards/overall': () => ({ json: view([withBonus]) }) });
    render(<App />);
    const table = await screen.findByRole('table', { name: /Worked All Europe 2027: Overall/ });
    expect(within(table).getByText(/includes Places activated: 2 \+10/)).toBeTruthy();
  });

  it('shows ranks, breakdown and movement as text, with callsigns linking to entrant pages', async () => {
    fakeApi({ ...signedOut, 'GET /contests/wae-2027/boards/overall': () => ({ json: view(ROWS) }) });
    render(<App />);
    const table = await screen.findByRole('table', { name: /Worked All Europe 2027: Overall/ });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(5);
    expect(within(rows[1]!).getByText('up 2 since last week')).toBeTruthy();
    expect(within(rows[2]!).getByText('no change since last week')).toBeTruthy();
    expect(within(rows[3]!).getByText('down 1 since last week')).toBeTruthy();
    expect(within(rows[4]!).getByText('new this week')).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: /Voice/ })).toBeTruthy();
    expect(within(table).getByRole('columnheader', { name: /Club/ })).toBeTruthy();
    expect(within(rows[1]!).getByRole('link', { name: 'G4OED' }).getAttribute('href')).toBe('/contests/wae-2027/entrants/G4OED');
  });

  it('leaves the group column out when no one in the table has a group (owner, 2026-12-14)', async () => {
    const rows = [row(1, 'G4OED', 30, undefined, null), row(2, 'M1DST', 20, undefined, null)];
    fakeApi({ ...signedOut, 'GET /contests/wae-2027/boards/overall': () => ({ json: view(rows) }) });
    render(<App />);
    const table = await screen.findByRole('table', { name: /Worked All Europe 2027: Overall/ });
    expect(within(table).queryByRole('columnheader', { name: /Club/ })).toBeNull();
  });

  it('puts an avatar beside each callsign: the badge, or the approved photo (027)', async () => {
    const rows = [{ ...row(1, 'G4OED', 30), avatar: 812 }, row(2, 'M1DST', 20)];
    fakeApi({ ...signedOut, 'GET /contests/wae-2027/boards/overall': () => ({ json: view(rows) }) });
    render(<App />);
    const table = await screen.findByRole('table', { name: /Worked All Europe 2027: Overall/ });
    const [, first, second] = within(table).getAllByRole('row');
    expect(first!.querySelector('img.avatar')!.getAttribute('src')).toBe('/api/v1/avatars/G4OED?v=812&size=small');
    expect(second!.querySelector('.avatar')!.textContent).toBe('DST');
    expect(within(second!).getByRole('link', { name: 'M1DST' })).toBeTruthy();
  });

  it('searches without re-ranking, with a polite count, and says when nothing matches', async () => {
    fakeApi({ ...signedOut, 'GET /contests/wae-2027/boards/overall': () => ({ json: view(ROWS) }) });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('table');
    await user.type(screen.getByLabelText('Find a callsign'), 'g4a');
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(within(rows[1]!).getByText('3rd')).toBeTruthy();
    expect(screen.getByText('1 of 4 entrants').getAttribute('aria-live')).toBe('polite');
    await user.clear(screen.getByLabelText('Find a callsign'));
    await user.type(screen.getByLabelText('Find a callsign'), 'zz');
    expect(screen.getByText('No callsign matches "zz".')).toBeTruthy();
  });

  it('sorts by a column with aria-sort, and switches boards with a labelled select', async () => {
    const api = fakeApi({
      ...signedOut,
      'GET /contests/wae-2027/boards/overall': () => ({ json: view(ROWS) }),
      'GET /contests/wae-2027/boards/swindon': () => ({ json: view([row(1, 'G4OED', 30)], 'swindon') }),
    });
    const user = userEvent.setup();
    render(<App />);
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('columnheader', { name: /Rank/ }).getAttribute('aria-sort')).toBe('ascending');
    await user.click(within(table).getByRole('button', { name: 'Callsign' }));
    expect(
      within(table)
        .getByRole('columnheader', { name: /Callsign/ })
        .getAttribute('aria-sort'),
    ).toBe('ascending');
    const first = within(within(table).getAllByRole('row')[1]!);
    expect(first.getAllByRole('link')[0]!.textContent).toBe('G4AND');
    // 021: the entrant link stays, with a small QRZ.com link beside it.
    expect(first.getByRole('link', { name: 'QRZ.com page for G4AND (opens in a new tab)' }).textContent).toBe('QRZ');
    await user.selectOptions(screen.getByLabelText('Leaderboard'), 'swindon');
    await waitFor(() => expect(window.location.pathname).toBe('/contests/wae-2027/leaderboards/swindon'));
    expect(await screen.findByRole('table', { name: /Swindon/ })).toBeTruthy();
    expect(api.calls.some((c) => c.path === '/contests/wae-2027/boards/swindon')).toBe(true);
  });

  it('says when there are no scores yet', async () => {
    fakeApi({ ...signedOut, 'GET /contests/wae-2027/boards/overall': () => ({ json: view([]) }) });
    render(<App />);
    expect(await screen.findByText('No scores yet.')).toBeTruthy();
  });
});

describe('Leaderboard adjustments (007 T024)', () => {
  it('shows an Adjustment column only when a judge has adjusted someone', async () => {
    fakeApi({ ...signedOut, 'GET /contests/wae-2027/boards/overall': () => ({ json: view(ROWS) }) });
    const { unmount } = render(<App />);
    const plain = await screen.findByRole('table', { name: /Worked All Europe 2027: Overall/ });
    expect(within(plain).queryByRole('columnheader', { name: 'Adjustment' })).toBeNull();
    unmount();
    fakeApi({
      ...signedOut,
      'GET /contests/wae-2027/boards/overall': () => ({
        json: view([
          { ...row(1, 'G4OED', 25), adjustment: -5 },
          { ...row(2, 'M1DST', 20), adjustment: 0 },
        ]),
      }),
    });
    render(<App />);
    const table = await screen.findByRole('table', { name: /Worked All Europe 2027: Overall/ });
    expect(within(table).getByRole('columnheader', { name: 'Adjustment' })).toBeTruthy();
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1]!).getByText('−5')).toBeTruthy();
    expect(within(rows[2]!).getByText('0')).toBeTruthy();
  });
});

describe('023: callsign tiles', () => {
  it('shows each callsign as tiles with letter values, and a screen reader hears the callsign once', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/leaderboards/overall');
    const values = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => [c, c === 'K' ? 5 : c === 'Q' ? 10 : 1]));
    const v = view([row(1, 'K1ABC', 13)]);
    fakeApi({ ...signedOut, 'GET /contests/wae-2027/boards/overall': () => ({ json: { ...v, board: { ...v.board, tiles: { values, digits: 'face' } } } }) });
    render(<App />);
    const link = await screen.findByRole('link', { name: 'K1ABC' });
    const tiles = link.querySelector('.tiles')!;
    expect(tiles.getAttribute('aria-hidden')).toBe('true');
    expect([...tiles.querySelectorAll('.tile')].map((t) => t.textContent)).toEqual(['K5', '11', 'A1', 'B1', 'C1']);
  });
});
