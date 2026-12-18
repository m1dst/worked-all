/** 037 T005 (US1): the home notice card (contracts/ui.md), with a fake API. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';

const NOTICE = { title: 'Example Contest 2027', text: 'The club’s next contest runs on its own site.', url: 'https://example.org/', linkText: 'Go to Example' };
const CONTEST = {
  id: 'wae-2027',
  title: 'Worked All Europe 2027',
  status: 'open',
  startsAt: '2027-01-01T00:00:00Z',
  uploadsCloseAt: new Date(Date.now() + 12.5 * 86_400_000).toISOString(),
  takingUploads: true,
  entrants: 41,
  board: { id: 'overall', title: 'Overall' },
  top: [{ rank: 1, callsign: 'G4OED', total: 54 }],
};

function show(notice: unknown, contests: unknown[]) {
  window.history.replaceState(null, '', '/');
  fakeApi({
    'GET /config': () => ({ json: { ...CONFIG, notice } }),
    'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
    'GET /home': () => ({ json: { contests, activity: [] } }),
  });
  render(<App />);
}

/** The cards of the Contests list, the list straight after the "Contests" heading. */
async function contestCards(): Promise<HTMLElement[]> {
  const heading = await screen.findByRole('heading', { level: 2, name: 'Contests' });
  let el = heading.nextElementSibling;
  while (el && !el.matches('ul.cards')) el = el.nextElementSibling;
  return el ? [...el.querySelectorAll<HTMLElement>(':scope > li.card')] : [];
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('Home notice card', () => {
  it('comes first, labelled as on another site, with one link out and nothing to enter', async () => {
    show(NOTICE, [CONTEST]);
    await screen.findByText('12 days left to upload');
    const [card, contest] = await contestCards();
    expect(card!.classList.contains('card--notice')).toBe(true);
    const c = within(card!);
    const h = c.getByRole('heading', { level: 3, name: 'Example Contest 2027' });
    expect(h.querySelector('a')).toBeNull();
    expect(c.getByText('On another site').classList.contains('tag')).toBe(true);
    expect(c.getByText('The club’s next contest runs on its own site.')).toBeTruthy();
    const links = c.getAllByRole('link');
    expect(links).toHaveLength(1);
    const link = c.getByRole('link', { name: 'Go to Example', description: 'On another site' });
    expect(link.getAttribute('href')).toBe('https://example.org/');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.hasAttribute('target')).toBe(false);
    expect(c.queryByRole('button')).toBeNull();
    expect(c.queryByText(/^Enter /)).toBeNull();
    expect(card!.querySelector('ol.top5')).toBeNull();
    expect(c.queryByText(/leaderboard|entrant/i)).toBeNull();
    // The contest card follows, unchanged.
    expect(within(contest!).getByRole('link', { name: 'Enter Worked All Europe 2027' })).toBeTruthy();
    expect(within(contest!).getByRole('link', { name: 'Full leaderboard (41 entrants)' })).toBeTruthy();
  });

  it('words the empty list so it does not contradict the card', async () => {
    show(NOTICE, []);
    expect(await screen.findByText('There are no Worked All contests to enter at the moment.')).toBeTruthy();
    expect(screen.queryByText('There are no contests to enter at the moment.')).toBeNull();
    expect(await contestCards()).toHaveLength(1);
  });

  it('shows nothing new when no notice is set', async () => {
    for (const notice of [null, undefined]) {
      show(notice, []);
      expect(await screen.findByText('There are no contests to enter at the moment.')).toBeTruthy();
      expect(document.querySelector('.card--notice')).toBeNull();
      expect(screen.queryByText('On another site')).toBeNull();
      document.body.innerHTML = '';
    }
  });

  it('waits for the config before showing the card', async () => {
    let release!: (v: unknown) => void;
    const pending = new Promise((r) => (release = r));
    window.history.replaceState(null, '', '/');
    fakeApi({
      'GET /config': () => ({ json: { ...CONFIG, notice: NOTICE } }),
      'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
      'GET /home': () => ({ json: { contests: [], activity: [] } }),
    });
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/config') ? pending.then(() => real(input, init)) : real(input, init),
    );
    render(<App />);
    expect(document.querySelector('.card--notice')).toBeNull();
    release(null);
    expect(await screen.findByText('On another site')).toBeTruthy();
  });
});
