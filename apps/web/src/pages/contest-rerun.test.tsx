/** 025 T027 (FR-018): a contest re-run from members' logs says so on its Overview and Results tabs. */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';

const NOTE = "Played on the club's earlier scoring service in 2026; re-run on this site from the members' logs.";
const OVERVIEW = {
  id: 'scrabble-2026',
  title: 'Scrabble 2026',
  tagline: null,
  status: 'judging',
  startsAt: '2026-01-01T00:00:00Z',
  endsAt: '2026-12-01T00:00:00Z',
  uploadsCloseAt: '2026-12-01T00:00:00Z',
  rule: 'You can enter if your callsign is on the members or invited list.',
  entrants: 21,
  boards: [{ id: 'year', title: 'The year', entrants: 21 }],
};
const routes = (rerun: boolean) => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
  'GET /contests/scrabble-2026': () => ({ json: rerun ? { ...OVERVIEW, rerun: { note: NOTE } } : OVERVIEW }),
});

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('the re-run note', () => {
  for (const tab of ['', '/results'])
    it(`shows once on ${tab ? 'Results' : 'Overview'}, as a plain paragraph after the heading`, async () => {
      window.history.replaceState(null, '', `/contests/scrabble-2026${tab}`);
      fakeApi(routes(true));
      render(<App />);
      const note = await screen.findByText(NOTE);
      expect(note.tagName).toBe('P');
      expect(screen.getAllByText(NOTE)).toHaveLength(1);
      expect(note.closest('[role="alert"], [aria-live]')).toBeNull();
    });

  it('is absent from other contests and other tabs', async () => {
    window.history.replaceState(null, '', '/contests/scrabble-2026');
    fakeApi(routes(false));
    render(<App />);
    await screen.findByRole('heading', { name: 'Scrabble 2026' });
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('is not on the Rules tab', async () => {
    window.history.replaceState(null, '', '/contests/scrabble-2026/rules');
    fakeApi(routes(true));
    render(<App />);
    await screen.findByRole('heading', { name: 'Scrabble 2026' });
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});
