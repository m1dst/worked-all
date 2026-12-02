/** 004 T044 (US2, FR-016, FR-019, FR-038): the entry page, with a fake API. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const RULE = 'You can enter if your callsign is on the members list.';
const contest = (declarations = [{ id: 'power', label: 'Power category', options: ['10W', '50W'], lock: 'on-first-upload' }]) => ({
  id: 'counties',
  title: 'Counties 2027',
  status: 'open',
  entryOpen: true,
  rule: RULE,
  declarations,
});
const entry = (over: Record<string, unknown> = {}) => ({
  contestId: 'counties',
  title: 'Counties 2027',
  status: 'active',
  group: null,
  declarations: { power: '10W' },
  enteredAt: '2027-01-10T12:00:00Z',
  firstUploadAt: null,
  locked: { power: false },
  ...over,
});
const signedIn = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }) };

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/contests/counties/enter');
});
afterEach(() => vi.unstubAllGlobals());

describe('Enter', () => {
  it('shows the rule, and refuses in words (not colour) when not eligible', async () => {
    fakeApi({
      ...signedIn,
      'GET /contests/counties/entry': () => ({
        json: { contest: contest([]), me: { eligible: false, reason: "G4OED isn't on the list this contest needs.", group: null } },
      }),
    });
    render(<App />);
    // The rule is stated under "Who can enter" and again in the refusal.
    expect(await screen.findAllByText(RULE, { exact: false, selector: 'p' })).toHaveLength(2);
    expect(screen.getByText("You can't enter this contest.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enter' })).toBeNull();
  });

  it('enters with a declaration chosen from a labelled radio group, then shows "Entered ✓"', async () => {
    let entered = false;
    const api = fakeApi({
      ...signedIn,
      'GET /contests/counties/entry': () => ({ json: { contest: contest(), me: { eligible: true, group: null, ...(entered ? { entry: entry() } : {}) } } }),
      'POST /contests/counties/entry': () => {
        entered = true;
        return { status: 201, json: { entry: entry() } };
      },
    });
    const user = userEvent.setup();
    render(<App />);
    const group = await screen.findByRole('group', { name: 'Power category' });
    await user.click(within(group).getByRole('radio', { name: '10W' }));
    await user.click(screen.getByRole('button', { name: 'Enter' }));
    expect(await screen.findByText(/Entered ✓/)).toBeTruthy();
    expect(api.calls.find((c) => c.method === 'POST')!.body).toEqual({ declarations: { power: '10W' } });
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeTruthy();
  });

  it('a locked declaration says why and cannot be changed', async () => {
    fakeApi({
      ...signedIn,
      'GET /contests/counties/entry': () => ({
        json: { contest: contest(), me: { eligible: true, group: null, entry: entry({ firstUploadAt: '2027-01-11T10:00:00Z', locked: { power: true } }) } },
      }),
    });
    render(<App />);
    expect(await screen.findByText(/Locked: chosen at your first upload/)).toBeTruthy();
    for (const radio of within(screen.getByRole('group', { name: 'Power category' })).getAllByRole('radio'))
      expect((radio as HTMLInputElement).disabled).toBe(true);
  });

  it('signed out: goes to sign in and back to this page', async () => {
    fakeApi({ 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) });
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/signin'));
    expect(new URLSearchParams(window.location.search).get('next')).toBe('/contests/counties/enter');
  });

  it('a session that ends mid-way keeps the choices for after signing in', async () => {
    fakeApi({
      ...signedIn,
      'GET /contests/counties/entry': () => ({ json: { contest: contest(), me: { eligible: true, group: null } } }),
      'POST /contests/counties/entry': () => apiError(401, 'SESSION_EXPIRED', 'Your session has expired.'),
      'POST /auth/login': () => apiError(401, 'INVALID_CREDENTIALS', 'no'),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(within(await screen.findByRole('group', { name: 'Power category' })).getByRole('radio', { name: '50W' }));
    await user.click(screen.getByRole('button', { name: 'Enter' }));
    await waitFor(() => expect(window.location.pathname).toBe('/signin'));
    expect(JSON.parse(window.sessionStorage.getItem('wa:pending-entry:counties')!)).toEqual({ power: '50W' });
  });
});
