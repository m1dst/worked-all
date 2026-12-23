/** 038 T009 (contracts/ui.md "Accounts list"; US1): search, status filter and paging in the address. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const row = (callsign: string, over: Record<string, unknown> = {}) => ({
  callsign,
  status: 'active',
  organiser: false,
  registeredAt: '2027-03-02T18:04:11Z',
  lastSeenAt: '2027-12-20T09:12:40Z',
  matchedAlias: null,
  ...over,
});

const LIST = {
  accounts: [
    row('M0AAA', { organiser: true }),
    row('G4ABC', { matchedAlias: 'G4ABD' }),
    row('G4SUS', { status: 'suspended', lastSeenAt: null }),
    row('G4DEL', { status: 'deleted' }),
  ],
  counts: { active: 212, suspended: 1, deleted: 4 },
  page: 1,
  pageSize: 50,
  total: 217,
};

beforeEach(() => {
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

function open(path = '/organiser/accounts', list: (url: URL) => unknown = () => ({ json: LIST })) {
  const api = fakeApi({
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
    'GET /me/roles': () => ({ json: { organiser: true, waiting: 0 } }),
    'GET /organiser/accounts': (_b, url) => list(url) as { json: unknown },
  });
  window.history.replaceState(null, '', path);
  render(<App />);
  return api;
}

const listCalls = (api: ReturnType<typeof open>) => api.calls.filter((c) => c.method === 'GET' && c.path === '/organiser/accounts');

describe('the accounts list', () => {
  it('shows each account with status in words, organiser, dates and "not known"', async () => {
    open();
    const table = await screen.findByRole('table', { name: /All accounts/ });
    const tr = (call: string) => within(table).getByRole('link', { name: call }).closest('tr')!;
    expect(tr('M0AAA').textContent).toContain('Organiser');
    expect(tr('G4ABC').textContent).toContain('(alias G4ABD)');
    expect(tr('G4SUS').textContent).toContain('Suspended');
    expect(tr('G4SUS').textContent).toContain('not known');
    expect(tr('G4DEL').textContent).toContain('Deleted');
    expect(within(table).getByRole('link', { name: 'G4ABC' }).getAttribute('href')).toBe('/organiser/accounts/G4ABC');
    expect(screen.getByText('Showing 1–4 of 217')).toBeTruthy();
  });

  it('searches through the address', async () => {
    const api = open();
    await screen.findByRole('table');
    await userEvent.type(screen.getByLabelText('Callsign or alias'), 'g4a');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(window.location.search).toBe('?q=G4A'));
    await waitFor(() => expect(listCalls(api).at(-1)!.path).toBe('/organiser/accounts'));
    expect(api.fetchMock.mock.calls.some(([u]) => String(u).includes('q=G4A'))).toBe(true);
  });

  it('filters by status with counts, marking the current one', async () => {
    open('/organiser/accounts?status=suspended');
    await screen.findByRole('table', { name: /Suspended accounts/ });
    const nav = screen.getByRole('navigation', { name: 'Status' });
    expect(within(nav).getByRole('link', { name: 'All (217)' })).toBeTruthy();
    const current = within(nav).getByRole('link', { name: 'Suspended (1)' });
    expect(current.getAttribute('aria-current')).toBe('true');
    expect(within(nav).getByRole('link', { name: 'Active (212)' }).getAttribute('href')).toBe('/organiser/accounts?status=active');
  });

  it('pages with Previous and Next', async () => {
    open('/organiser/accounts?page=2', () => ({ json: { ...LIST, page: 2, accounts: Array.from({ length: 50 }, (_, i) => row(`G4A${i}`)) } }));
    await screen.findByRole('table');
    expect(screen.getByText('Showing 51–100 of 217')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Previous' }).getAttribute('href')).toBe('/organiser/accounts');
    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe('/organiser/accounts?page=3');
  });

  it('says when nothing matches, with a way to clear the search', async () => {
    open('/organiser/accounts?q=G4ZZZ', () => ({ json: { ...LIST, accounts: [], counts: { active: 0, suspended: 0, deleted: 0 }, total: 0 } }));
    expect(await screen.findByText('No accounts match G4ZZZ.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Clear the search' }).getAttribute('href')).toBe('/organiser/accounts');
  });

  it('shows the error summary with Retry when the list fails', async () => {
    let fail = true;
    open('/organiser/accounts', () => (fail ? apiError(500, 'INTERNAL', 'Something went wrong.') : { json: LIST }));
    expect(await screen.findByText(/Something went wrong/)).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('table')).toBeTruthy();
  });
});
