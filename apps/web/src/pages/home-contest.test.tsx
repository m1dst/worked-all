/** 006 T018 (US2): the home page and contest tabs, with a fake API. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';
import { timeLeft } from './Home.js';

const me = (signedIn: boolean) => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: signedIn, principal: signedIn ? PRINCIPAL : null } }),
});
const HOME = {
  contests: [
    {
      id: 'wae-2027',
      title: 'Worked All Europe 2027',
      status: 'open',
      startsAt: '2027-01-01T00:00:00Z',
      uploadsCloseAt: new Date(Date.now() + 12.5 * 86_400_000).toISOString(),
      takingUploads: true,
      entrants: 41,
      board: { id: 'overall', title: 'Overall' },
      top: [
        { rank: 1, callsign: 'G4OED', total: 54 },
        { rank: 2, callsign: 'M1DST', total: 50 },
      ],
    },
    {
      id: 'wac-2028',
      title: 'Counties 2028',
      status: 'published',
      startsAt: '2028-01-01T00:00:00Z',
      uploadsCloseAt: '2028-12-05T00:00:00Z',
      takingUploads: false,
      entrants: 0,
      board: null,
      top: [],
    },
  ],
  activity: [{ contest: 'wae-2027', callsign: 'G4OED', label: 'Andorra · 6m · Voice', on: '2027-03-04' }],
};
const OVERVIEW = {
  id: 'wae-2027',
  title: 'Worked All Europe 2027',
  tagline: null,
  status: 'open',
  startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-12-01T00:00:00Z',
  uploadsCloseAt: '2027-12-05T00:00:00Z',
  rule: 'You can enter if your callsign is on the members or invited list.',
  entrants: 41,
  boards: [{ id: 'overall', title: 'Overall', entrants: 41 }],
};
const RULES = {
  title: 'Worked All Europe 2027',
  sections: [
    {
      id: 'at-a-glance',
      heading: 'At a glance',
      blocks: [
        { kind: 'paragraph', text: 'Work European countries.' },
        { kind: 'list', items: ['One', 'Two'] },
        { kind: 'table', caption: 'Bands', head: ['Band', 'Points'], rows: [['20m', '1']] },
        { kind: 'example', caption: 'Examples', rows: [['DL1ABC 20m CW', 'Germany', '1']] },
        { kind: 'callout', text: 'Read the notes.' },
      ],
    },
  ],
};
const routes = (signedIn: boolean) => ({
  ...me(signedIn),
  'GET /home': () => ({ json: HOME }),
  'GET /contests/wae-2027': () => ({ json: OVERVIEW }),
  'GET /contests/wae-2027/rules': () => ({ json: RULES }),
  'GET /contests/wae-2027/changelog': () => ({
    json: [{ at: '2027-03-14T03:00:00Z', kind: 'country-file', text: "Country file updated. 3 entrants' totals changed." }],
  }),
});

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('Home', () => {
  it('shows time left, the top five, activity, and the call to action for visitors', async () => {
    window.history.replaceState(null, '', '/');
    fakeApi(routes(false));
    render(<App />);
    expect(await screen.findByText('12 days left to upload')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Worked All Europe 2027: top 2' })).toBeTruthy();
    expect(screen.getByText(/Opens 1 Jan 2028/)).toBeTruthy();
    expect(screen.getByText(/worked Andorra · 6m · Voice/)).toBeTruthy();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: 'Register' })).toBeTruthy();
    expect(within(main).queryByRole('link', { name: 'Upload your log' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Full leaderboard (41 entrants)' }).getAttribute('href')).toBe('/contests/wae-2027/leaderboards/overall');
  });

  it('offers signed-in entrants "Upload your log"', async () => {
    window.history.replaceState(null, '', '/');
    fakeApi(routes(true));
    render(<App />);
    expect(await screen.findByRole('link', { name: 'Upload your log' })).toBeTruthy();
    expect(within(screen.getByRole('main')).queryByRole('link', { name: 'Register' })).toBeNull();
  });

  it('words the time left', () => {
    const now = Date.UTC(2027, 0, 1);
    expect(timeLeft(new Date(now + 1.5 * 86_400_000).toISOString(), now)).toBe('1 day left to upload');
    expect(timeLeft(new Date(now + 0.5 * 86_400_000).toISOString(), now)).toBe('Last day to upload');
  });
});

describe('Contest page', () => {
  it('023: links the rules to the secret-bonus checker when the contest has secret bonuses', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/rules');
    fakeApi({
      ...routes(false),
      'GET /contests/wae-2027/rules': () => ({
        json: { ...RULES, secretBonuses: [{ scope: 'jan', fingerprint: 'ab'.repeat(32), revealsAt: '2027-12-05T00:00:00Z', revealed: null }] },
      }),
    });
    render(<App />);
    const link = await screen.findByRole('link', { name: 'Check the secret bonuses' });
    expect(link.getAttribute('href')).toBe('/contests/wae-2027/secrets');
  });

  it('has tabs as links with aria-current, and renders every rules block kind', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/rules');
    fakeApi(routes(false));
    render(<App />);
    const tabs = await screen.findByRole('navigation', { name: 'Contest' });
    expect(within(tabs).getByRole('link', { name: 'Rules' }).getAttribute('aria-current')).toBe('page');
    expect(within(tabs).getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBeNull();
    expect(await screen.findByRole('heading', { name: 'At a glance' })).toBeTruthy();
    expect(screen.getByText('Work European countries.')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Bands' })).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Examples' })).toBeTruthy();
    expect(screen.getByText('Read the notes.')).toBeTruthy();
  });

  it('overview and changelog', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027');
    fakeApi(routes(false));
    const { unmount } = render(<App />);
    expect(await screen.findByText('You can enter if your callsign is on the members or invited list.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Overall' }).getAttribute('href')).toBe('/contests/wae-2027/leaderboards/overall');
    unmount();
    window.history.replaceState(null, '', '/contests/wae-2027/changelog');
    render(<App />);
    expect(await screen.findByText("Country file updated. 3 entrants' totals changed.")).toBeTruthy();
  });

  it('011: a contest with periods says what this month counts, linking its board', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027');
    fakeApi({
      ...routes(false),
      'GET /contests/wae-2027': () => ({
        json: { ...OVERVIEW, currentSegment: { id: 'mar', title: 'March: club members', counts: 'Collect members.', board: 'mar' } },
      }),
    });
    render(<App />);
    const notice = (await screen.findByText(/This month:/)).closest('p')!;
    expect(notice.textContent).toBe('This month: March: club members, Collect members.');
    expect(screen.getByRole('link', { name: 'March: club members' }).getAttribute('href')).toBe('/contests/wae-2027/leaderboards/mar');
  });
});
