/** 024 (contracts/ui.md): the organiser link, the organiser page and its confirmations. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const OVERVIEW = {
  waiting: [
    {
      code: 'aliases-waiting',
      text: '1 alias request waiting (aliases pending)',
      command: 'npm run admin -- aliases pending --env remote',
      site: '/organiser#aliases',
      count: 1,
    },
    { code: 'backup-none', text: 'no backup yet (backup)', command: 'npm run admin -- backup --env remote --encrypt', site: null, count: 1 },
  ],
  notices: [{ at: 1_800_000_000, kind: 'organiser.grant', text: 'G4OED was made an organiser by owner.' }],
  organisers: [{ callsign: 'G4OED', grantedAt: 1_800_000_000, grantedBy: 'organiser:owner', email: null, you: true }],
  you: { callsign: 'G4OED', email: null, emailStatus: null },
  email: { available: false },
  contests: [{ id: 'wae-2027', title: 'Worked All Europe 2027', status: 'open', next: null }],
};

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  // jsdom has no showModal; the dialog falls back to the open attribute.
  window.history.replaceState(null, '', '/organiser');
});
afterEach(() => vi.unstubAllGlobals());

const routes = (extra = {}) => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
  'GET /me/roles': () => ({ json: { organiser: true, waiting: 2 } }),
  'GET /organiser': () => ({ json: OVERVIEW }),
  'GET /organiser/aliases': () => ({ json: { requests: [{ id: 7, callsign: 'M0BBB', alias: 'M7BBB', requestedAt: 1_800_000_000 }] } }),
  'GET /organiser/members/held': () => ({ json: { runs: [] } }),
  ...extra,
});

describe('Organiser', () => {
  it('shows the header link with the count in its name', async () => {
    fakeApi(routes());
    render(<App />);
    const link = await screen.findByRole('link', { name: /^Organiser\s*2\s*waiting$/ });
    expect(link.getAttribute('href')).toBe('/organiser');
  });

  it('lists waiting items, linking those the site handles and showing the command for the rest', async () => {
    fakeApi(routes());
    render(<App />);
    const waiting = await screen.findByRole('region', { name: 'Waiting' });
    expect(within(waiting).getByRole('link', { name: '1 alias request waiting (aliases pending)' }).getAttribute('href')).toBe('#aliases');
    expect(within(waiting).getByText('npm run admin -- backup --env remote --encrypt')).toBeTruthy();
    expect(screen.getByText(/You're the only organiser/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Remove G4OED' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Email isn't set up for this site yet/)).toBeTruthy();
  });

  it('approves an alias request with a reason', async () => {
    const api = fakeApi(routes({ 'POST /organiser/aliases/7/approve': () => ({ json: { alias: 'M7BBB' } }) }));
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve M7BBB' }));
    const dialog = screen.getByRole('dialog', { name: 'Link M7BBB to M0BBB?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(within(dialog).getByText('Give a reason; it goes in the audit trail.')).toBeTruthy();
    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'club portable call');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/aliases/7/approve', body: { reason: 'club portable call' } }));
    expect(await screen.findByText('M7BBB is now linked to M0BBB.')).toBeTruthy();
  });

  it('needs the callsign typed to make an organiser, and shows refusals in the dialog', async () => {
    const api = fakeApi(
      routes({
        'POST /organiser/organisers': () => apiError(409, 'ORGANISER_REFUSED', "M0ZZZ isn't a registered, active entrant.", { reason: 'not_registered' }),
      }),
    );
    render(<App />);
    await userEvent.type(await screen.findByLabelText('Make an organiser (a registered callsign)'), 'm0zzz');
    await userEvent.click(screen.getByRole('button', { name: 'Make an organiser' }));
    const dialog = screen.getByRole('dialog', { name: 'Make M0ZZZ an organiser?' });
    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'committee');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Make organiser' }));
    expect(within(dialog).getByText('Type M0ZZZ to confirm.')).toBeTruthy();
    await userEvent.type(within(dialog).getByLabelText('Type M0ZZZ to confirm'), 'M0ZZZ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Make organiser' }));
    expect(await within(dialog).findByText("M0ZZZ isn't a registered, active entrant.")).toBeTruthy();
    expect(api.calls.find((c) => c.path === '/organiser/organisers')?.body).toEqual({ callsign: 'M0ZZZ', reason: 'committee', confirm: 'M0ZZZ' });
  });

  it('says the page is for organisers when the API answers 404', async () => {
    fakeApi(routes({ 'GET /me/roles': () => ({ json: { organiser: false } }), 'GET /organiser': () => apiError(404, 'NOT_FOUND', 'Not found.') }));
    render(<App />);
    expect(await screen.findByText(/This page is for the club's organisers/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Organiser/ })).toBeNull();
  });
});
