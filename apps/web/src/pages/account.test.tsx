/** 004 T075 (US7 AS1–AS2; FR-029, FR-030; research R13): the account page. */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const ME = {
  principal: { ...PRINCIPAL, aliases: ['M7OED'] },
  registeredAt: '2027-01-10T12:00:00Z',
  aliases: [{ callsign: 'M7OED', status: 'approved' }],
  aliasRequests: [{ id: 4, callsign: 'GB2OED', status: 'requested', requestedAt: '2027-01-11T09:00:00Z' }],
  entries: [
    {
      contestId: 'wae-2027',
      title: 'Worked All Europe 2027',
      status: 'active',
      group: 'ANDOVER',
      declarations: {},
      enteredAt: '2027-01-10T12:00:00Z',
      firstUploadAt: null,
    },
  ],
  sessions: [
    { current: true, createdAt: '2027-01-10T12:00:00Z', lastSeenAt: '2027-01-10T12:00:00Z', expiresAt: '2027-02-09T12:00:00Z' },
    { current: false, createdAt: '2027-01-09T08:00:00Z', lastSeenAt: '2027-01-09T09:00:00Z', expiresAt: '2027-02-08T08:00:00Z' },
  ],
};

let signedIn = true;
beforeEach(() => {
  signedIn = true;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/account');
});
afterEach(() => vi.unstubAllGlobals());

const routes = (extra = {}) => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: signedIn ? { authenticated: true, principal: PRINCIPAL } : { authenticated: false, principal: null } }),
  'GET /me': () => ({ json: ME }),
  ...extra,
});

describe('Account', () => {
  it('links each active entry to its public progress page (006 FR-016)', async () => {
    fakeApi(routes());
    render(<App />);
    const link = await screen.findByRole('link', { name: 'Your progress in Worked All Europe 2027' });
    expect(link.getAttribute('href')).toBe('/contests/wae-2027/entrants/G4OED');
  });

  it('shows every item the site holds, and offers the data download', async () => {
    fakeApi(routes());
    render(<App />);
    expect(await screen.findByRole('heading', { level: 2, name: 'G4OED' })).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === 'LI' && /^M7OED\s*linked$/.test(el.textContent ?? ''))).toBeTruthy();
    expect(screen.getByText(/GB2OED: Waiting for the organiser/)).toBeTruthy();
    expect(screen.getByText('Worked All Europe 2027')).toBeTruthy();
    expect(screen.getByText('Club: ANDOVER')).toBeTruthy();
    expect(screen.getByText(/This device: signed in/)).toBeTruthy();
    expect(screen.getByText(/Another device: signed in/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Download my data' }).getAttribute('href')).toBe('/api/v1/me/export');
  });

  it('deleting needs the callsign typed, then signs out', async () => {
    const api = fakeApi(routes({ 'POST /me/delete': () => ({ json: { deleted: true } }), 'GET /contests': () => ({ json: [] }) }));
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Delete my account' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete your account?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
    expect(within(dialog).getByText('Type G4OED to confirm.')).toBeTruthy();
    expect(api.calls.find((c) => c.path === '/me/delete')).toBeUndefined();
    await user.type(within(dialog).getByLabelText('Type G4OED to confirm'), 'g4oed');
    await user.click(within(dialog).getByRole('button', { name: 'Delete my account' }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(api.calls.find((c) => c.path === '/me/delete')!.body).toEqual({ confirmCallsign: 'g4oed' });
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Sign in' })).toBeTruthy();
  });

  it('requests an alias and reports refusals against the field', async () => {
    fakeApi(
      routes({
        'POST /me/aliases': () =>
          apiError(409, 'ALIAS_UNAVAILABLE', 'G4XYZ is already in use. Ask the organiser if it should be yours.', { field: 'callsign' }),
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByLabelText('Ask to link another callsign'), 'G4XYZ');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText(/G4XYZ is already in use/)).toBeTruthy();
  });

  it('calls its hooks the same way signed out and signed in (no hooks-order error)', async () => {
    const errors: unknown[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => errors.push(a));
    signedIn = false;
    fakeApi(routes());
    const view = render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/signin'));
    signedIn = true;
    window.history.replaceState(null, '', '/account');
    await act(async () => {
      view.unmount();
      render(<App />);
    });
    expect(await screen.findByRole('heading', { level: 2, name: 'G4OED' })).toBeTruthy();
    expect(errors.filter((e) => /hook|Rendered (more|fewer) hooks/i.test(JSON.stringify(e)))).toEqual([]);
    spy.mockRestore();
  });
});
