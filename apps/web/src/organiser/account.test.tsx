/** 038 (contracts/ui.md "One account"): the account page's sections (US2), actions (US3–US5) and dialogs. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';
import type { AccountDetail } from './accounts-api.js';

const yes = { allowed: true } as const;

function detail(over: Omit<Partial<AccountDetail>, 'account'> & { account?: Partial<AccountDetail['account']> } = {}): AccountDetail {
  const { account, ...rest } = over;
  return {
    account: {
      callsign: 'G4ABC',
      status: 'active',
      organiser: false,
      you: false,
      registeredAt: '2027-03-02T18:04:11Z',
      lastSeenAt: '2027-12-20T09:12:40Z',
      liveSessions: 2,
      ...account,
    },
    aliases: [
      { callsign: 'G4ABD', status: 'approved' },
      { callsign: 'G4ABE', status: 'revoked' },
    ],
    aliasRequests: [{ callsign: 'M4ABC', status: 'requested', requestedAt: '2027-11-01T10:00:00Z', decidedAt: null, reason: null }],
    entries: [{ contestId: 'wac-2027', title: 'Worked All Counties 2027', status: 'active', group: 'Club', declarations: { power: 'low' } }],
    uploads: [
      {
        at: '2027-12-01T10:00:00Z',
        completedAt: '2027-12-01T10:00:05Z',
        source: 'N1MM',
        mode: 'merge',
        status: 'completed',
        received: 412,
        accepted: 398,
        duplicate: 10,
        rejected: 4,
        removed: 0,
      },
    ],
    history: [
      { at: '2027-12-10T10:00:00Z', action: 'entrant.suspend', by: 'M0XYZ', reason: 'logs under review' },
      { at: '2027-12-09T10:00:00Z', action: 'recovery.issue', by: 'command line', reason: 'lost key' },
      { at: '2027-12-08T10:00:00Z', action: 'entrant.delete', by: 'member', reason: 'Deleted by the entrant' },
    ],
    deletion: {
      rescored: [{ id: 'wac-2027', title: 'Worked All Counties 2027', status: 'open' }],
      withdrawn: [],
      kept: [{ id: 'wac-2026', title: 'Worked All Counties 2026' }],
    },
    actions: { suspend: yes, restore: { allowed: false, why: 'not_suspended' }, delete: yes },
    ...rest,
  };
}

beforeEach(() => {
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

function openAccount(view: () => AccountDetail = () => detail(), extra: Parameters<typeof fakeApi>[0] = {}, path = '/organiser/accounts/G4ABC') {
  const api = fakeApi({
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
    'GET /me/roles': () => ({ json: { organiser: true, waiting: 0 } }),
    'GET /organiser/accounts/G4ABC': () => ({ json: view() }),
    ...extra,
  });
  window.history.replaceState(null, '', path);
  render(<App />);
  return api;
}

describe('the account page (US2)', () => {
  it('titles the page with the callsign, status and organiser in words', async () => {
    openAccount(() => detail({ account: { organiser: true } }));
    const h1 = await screen.findByRole('heading', { level: 1, name: /G4ABC/ });
    expect(h1).toBeTruthy();
    expect(await screen.findByText('Active · Organiser')).toBeTruthy();
  });

  it('shows sign-in, aliases, entries, uploads and history', async () => {
    openAccount();
    const signIn = await screen.findByRole('region', { name: 'Sign-in' });
    expect(signIn.textContent).toContain('2 Mar 2027');
    expect(signIn.textContent).toContain('2 devices');
    expect(signIn.textContent).toContain('20 Dec 2027');

    const aliases = screen.getByRole('region', { name: 'Aliases' });
    expect(aliases.textContent).toContain('G4ABD (approved)');
    expect(aliases.textContent).toContain('G4ABE (revoked)');
    expect(aliases.textContent).toContain('M4ABC');

    const entries = screen.getByRole('region', { name: 'Entries' });
    expect(within(entries).getByRole('link', { name: 'Worked All Counties 2027' }).getAttribute('href')).toBe('/contests/wac-2027');
    expect(entries.textContent).toContain('Club');
    expect(entries.textContent).toContain('power: low');

    const uploads = screen.getByRole('region', { name: 'Uploads' });
    const cells = within(uploads)
      .getAllByRole('cell')
      .map((c) => c.textContent);
    expect(cells).toEqual(expect.arrayContaining(['N1MM', '412', '398', '10', '4', '0']));

    const history = screen.getByRole('region', { name: 'History' });
    expect(history.textContent).toContain('Suspended by M0XYZ');
    expect(history.textContent).toContain('logs under review');
    expect(history.textContent).toContain('Recovery code issued from the command line');
    expect(history.textContent).toContain('Deleted by the member');
  });

  it('says so when a section is empty, and "not known" for no sign-in', async () => {
    openAccount(() => detail({ account: { lastSeenAt: null, liveSessions: 0 }, aliases: [], aliasRequests: [], entries: [], uploads: [], history: [] }));
    const signIn = await screen.findByRole('region', { name: 'Sign-in' });
    expect(signIn.textContent).toContain('not known');
    expect(screen.getByText('No aliases.')).toBeTruthy();
    expect(screen.getByText('No entries.')).toBeTruthy();
    expect(screen.getByText('No uploads.')).toBeTruthy();
    expect(screen.getByText('No organiser actions yet.')).toBeTruthy();
  });

  it('goes back to the list with its search kept', async () => {
    openAccount(undefined, {}, '/organiser/accounts/G4ABC?q=G4A&status=active');
    const back = await screen.findByRole('link', { name: 'Back to accounts' });
    expect(back.getAttribute('href')).toBe('/organiser/accounts?q=G4A&status=active');
  });

  it('says when there is no such account', async () => {
    openAccount(undefined, { 'GET /organiser/accounts/G4ABC': () => apiError(404, 'NOT_FOUND', 'No account has the callsign G4ABC.') });
    expect(await screen.findByText('No account has the callsign G4ABC.')).toBeTruthy();
  });
});
