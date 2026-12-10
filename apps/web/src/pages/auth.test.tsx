/** 004 T034 (US1, FR-001, FR-004, FR-038, FR-039): the register and sign-in pages, with a fake API. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi, KEY, PRINCIPAL } from '../test-api.js';

const signedOut = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) };
const account = {
  'GET /me': () => ({ json: { principal: PRINCIPAL, registeredAt: '2027-01-10T12:00:00Z', aliases: [], aliasRequests: [], entries: [], sessions: [] } }),
};

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

const at = (path: string) => window.history.replaceState(null, '', path);

describe('Register', () => {
  it('reports a bad callsign against its field, announced and tied to the input', async () => {
    at('/register');
    fakeApi({
      ...signedOut,
      'POST /auth/register': () =>
        apiError(400, 'VALIDATION_FAILED', '"MOIEP" isn\'t a valid callsign. Check for the letter O where a zero (0) belongs, e.g. M0IEP.', {
          field: 'callsign',
          hint: 'letter-o-for-zero',
        }),
    });
    const user = userEvent.setup();
    render(<App />);
    const input = await screen.findByLabelText('Your callsign');
    await user.click(screen.getByRole('button', { name: 'Register' }));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Enter your callsign.')).toBeTruthy();
    await user.type(input, 'MOIEP');
    await user.click(screen.getByRole('button', { name: 'Register' }));
    const err = await screen.findByText(/letter O where a zero/);
    expect(input.getAttribute('aria-describedby')).toContain(err.closest('p')!.id);
  });

  it('shows the key once in a dialog with the password-manager form, then goes to ?next=', async () => {
    at('/register?next=/contests/wae-2027/enter');
    fakeApi({
      ...signedOut,
      'POST /auth/register': () => ({ status: 201, json: { principal: PRINCIPAL, accessKey: KEY } }),
      'GET /contests/wae-2027/entry': () => ({ status: 404, json: {} }),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByLabelText('Your callsign'), 'g4oed');
    await user.click(screen.getByRole('button', { name: 'Register' }));
    const dialog = await screen.findByRole('dialog');
    expect(screen.getByTestId('access-key').textContent).toBe(KEY);
    expect(dialog.querySelector('input[autocomplete="username"]')).toBeTruthy();
    expect((dialog.querySelector('input[autocomplete="new-password"]') as HTMLInputElement).value).toBe(KEY);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeNull();
    await user.click(screen.getByRole('checkbox', { name: /I have saved my access key/ }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(window.location.pathname).toBe('/contests/wae-2027/enter'));
    expect(window.localStorage.getItem('wa:rememberedKey.v1')).toBeNull();
  });
});

describe('Sign in', () => {
  it("stays signed in when the page's first session check answers after the sign-in", async () => {
    at('/signin');
    fakeApi({ ...signedOut, ...account, 'POST /auth/login': () => ({ json: { authenticated: true, principal: PRINCIPAL } }) });
    // Hold the first /auth/me (sent on load, before signing in) until the sign-in has finished.
    const fake = globalThis.fetch;
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/auth/me')) await held;
      return fake(input, init);
    });
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByLabelText('Callsign'), 'g4oed');
    await user.type(screen.getByLabelText('Access key'), KEY);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(window.location.pathname).toBe('/account'));
    release();
    expect(await screen.findByRole('heading', { level: 2, name: 'G4OED' })).toBeTruthy();
    expect(window.location.pathname).toBe('/account');
  });

  it('uses username/current-password autocomplete and remembers the key only when ticked', async () => {
    at('/signin');
    const api = fakeApi({ ...signedOut, ...account, 'POST /auth/login': () => ({ json: { authenticated: true, principal: PRINCIPAL } }) });
    const user = userEvent.setup();
    render(<App />);
    const call = await screen.findByLabelText('Callsign');
    const key = screen.getByLabelText('Access key');
    expect(call.getAttribute('autocomplete')).toBe('username');
    expect(key.getAttribute('autocomplete')).toBe('current-password');
    expect(key.getAttribute('type')).toBe('password');
    await user.type(call, 'g4oed');
    await user.type(key, KEY);
    await user.click(screen.getByRole('checkbox', { name: /Remember my access key/ }));
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(window.location.pathname).toBe('/account'));
    expect(api.calls.find((c) => c.path === '/auth/login')!.body).toEqual({ callsign: 'g4oed', accessKey: KEY });
    expect(JSON.parse(window.localStorage.getItem('wa:rememberedKey.v1')!)).toEqual({ callsign: 'G4OED', accessKey: KEY });
  });

  it('says when to try again after too many attempts', async () => {
    at('/signin');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 0, 10, 12, 0) });
    fakeApi({
      ...signedOut,
      'POST /auth/login': () => apiError(429, 'RATE_LIMITED', 'Too many attempts.', { retryAfterSeconds: 1500 }, { 'Retry-After': '1500' }),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByLabelText('Callsign'), 'G4OED');
    await user.type(screen.getByLabelText('Access key'), KEY);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Try again after 12:25 UTC');
    vi.useRealTimers();
  });

  it('explains a key from another site', async () => {
    at('/signin');
    fakeApi({ ...signedOut, 'POST /auth/login': () => apiError(401, 'INVALID_CREDENTIALS', 'Callsign or access key is incorrect.', { wrongProduct: true }) });
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByLabelText('Callsign'), 'G4OED');
    await user.type(screen.getByLabelText('Access key'), KEY.replace('WA', 'WM'));
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/That key belongs to another site \(it doesn't start with WA-\)/)).toBeTruthy();
  });
});
