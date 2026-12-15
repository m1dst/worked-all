/** 031 T014, T027 (contracts/ui.md): the newsletter on the Organiser page, and its own page. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const BASE = {
  email: { available: true },
  address: { set: true, masked: 'c…@groups.example', status: 'ok' },
  quiet: 'skip',
  note: null,
  noteWeek: '2027-W09',
  issue: null,
  last: null,
  nextSend: '2027-03-08T07:00:00Z',
};
const PREPARED = {
  ...BASE,
  issue: {
    week: '2027-W09',
    state: 'prepared',
    gatheredAt: '2027-03-07T20:00:00Z',
    subject: 'Worked All this week: 1–7 March',
    sentAt: null,
    heldBy: null,
    reason: null,
    failure: null,
  },
};

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

const routes = (newsletter: unknown, extra = {}) => ({
  'GET /config': () => ({ json: { ...CONFIG, sourceUrl: 'https://github.com/example/worked-all' } }),
  'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
  'GET /me/roles': () => ({ json: { organiser: true, waiting: 0 } }),
  'GET /organiser': () => ({
    json: {
      waiting: [],
      notices: [],
      organisers: [{ callsign: 'G4OED', grantedAt: 1_800_000_000, grantedBy: 'organiser:owner', email: null, you: true }],
      you: { callsign: 'G4OED', email: null, emailStatus: null },
      email: { available: true },
      contests: [],
    },
  }),
  'GET /organiser/aliases': () => ({ json: { requests: [] } }),
  'GET /organiser/members/held': () => ({ json: { runs: [] } }),
  'GET /organiser/avatars': () => ({ json: { waiting: [] } }),
  'GET /organiser/newsletter': () => ({ json: newsletter }),
  ...extra,
});

describe('the Organiser page section', () => {
  beforeEach(() => window.history.replaceState(null, '', '/organiser'));

  it('says when email is not set up', async () => {
    fakeApi(routes({ ...BASE, email: { available: false } }));
    render(<App />);
    const s = await screen.findByRole('region', { name: 'Weekly newsletter' });
    expect(await within(s).findByText(/Email isn't set up on this site, so the newsletter can't be sent/)).toBeTruthy();
    expect(within(s).getByRole('link', { name: 'How to set it up' }).getAttribute('href')).toBe(
      'https://github.com/example/worked-all/blob/main/docs/OPERATIONS.md#weekly-newsletter',
    );
  });

  it('asks for the address first', async () => {
    fakeApi(routes({ ...BASE, address: { set: false, masked: null, status: null } }));
    render(<App />);
    const s = await screen.findByRole('region', { name: 'Weekly newsletter' });
    expect(await within(s).findByText(/No newsletter is sent until you set the mailing list's address/)).toBeTruthy();
    expect(within(s).getByRole('link', { name: 'Set it up' }).getAttribute('href')).toBe('/organiser/newsletter');
  });

  it('shows the masked address and the next send', async () => {
    fakeApi(routes(BASE));
    render(<App />);
    const s = await screen.findByRole('region', { name: 'Weekly newsletter' });
    expect(await within(s).findByText('c…@groups.example')).toBeTruthy();
    expect(within(s).getByText('Every Monday at 07:00 UTC')).toBeTruthy();
    expect(within(s).getByText('Next issue: Monday 8 March at 07:00 UTC.')).toBeTruthy();
    expect(within(s).getByRole('link', { name: 'Preview and settings' })).toBeTruthy();
  });
});

describe('the newsletter page', () => {
  beforeEach(() => window.history.replaceState(null, '', '/organiser/newsletter'));

  it('saves the address with a reason and sends a test', async () => {
    const api = fakeApi(
      routes(
        { ...BASE, address: { set: false, masked: null, status: null } },
        {
          'POST /organiser/newsletter/address': () => ({ json: { set: true, masked: 'c…@groups.example' } }),
          'POST /organiser/newsletter/test': () => ({ json: { status: 'unverified', code: 'E_RECIPIENT_PLAN_RESTRICTED' } }),
        },
      ),
    );
    render(<App />);
    await userEvent.type(await screen.findByLabelText('List address'), 'club@groups.example');
    const address = screen.getByRole('region', { name: 'Mailing list address' });
    await userEvent.type(within(address).getByLabelText('Reason (for the audit trail)'), 'the club list');
    await userEvent.click(within(address).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.calls).toContainEqual({
        method: 'POST',
        path: '/organiser/newsletter/address',
        body: { address: 'club@groups.example', reason: 'the club list' },
      }),
    );
  });

  it('shows "needs verifying" with the guide link after a test', async () => {
    fakeApi(routes(BASE, { 'POST /organiser/newsletter/test': () => ({ json: { status: 'unverified', code: 'E_RECIPIENT_PLAN_RESTRICTED' } }) }));
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Send test' }));
    expect(await screen.findByText(/Cloudflare needs to verify this address first/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See how to verify a mailing list without emailing every member.' })).toBeTruthy();
  });

  it('saves quiet weeks', async () => {
    const api = fakeApi(routes(BASE, { 'POST /organiser/newsletter/settings': () => ({ json: { quiet: 'short' } }) }));
    render(<App />);
    await userEvent.click(await screen.findByLabelText(/Send a short issue/));
    const quiet = screen.getByRole('region', { name: 'Quiet weeks' });
    await userEvent.type(within(quiet).getByLabelText('Reason (for the audit trail)'), 'keep in touch');
    await userEvent.click(within(quiet).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/newsletter/settings', body: { quiet: 'short', reason: 'keep in touch' } }),
    );
  });

  it('counts the note to 1,000 and saves it', async () => {
    const api = fakeApi(routes(BASE, { 'POST /organiser/newsletter/note': () => ({ json: { note: { week: '2027-W09', text: 'Field Day!' } } }) }));
    render(<App />);
    const note = await screen.findByLabelText('Note (2027-W09)');
    await userEvent.type(note, 'Field Day!');
    expect(screen.getByText('10 of 1,000 characters')).toBeTruthy();
    expect(note.getAttribute('maxLength')).toBe('1000');
    const section = screen.getByRole('region', { name: "Note for this week's issue" });
    await userEvent.type(within(section).getByLabelText('Reason (for the audit trail)'), 'news');
    await userEvent.click(within(section).getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/newsletter/note', body: { text: 'Field Day!', reason: 'news' } }));
  });

  it("shows this week's issue: the preview frame, hold with a reason, send now", async () => {
    const api = fakeApi(
      routes(PREPARED, {
        'POST /organiser/newsletter/hold': () => ({ json: { week: '2027-W09', state: 'held' } }),
        'POST /organiser/newsletter/send': () => ({ json: { status: 'sent' } }),
      }),
    );
    render(<App />);
    const issue = await screen.findByRole('region', { name: "This week's issue" });
    expect(await within(issue).findByText(/ready and goes out Monday 8 March at 07:00 UTC/)).toBeTruthy();
    expect(within(issue).getByText(/Gathered Sunday 7 March at 20:00 UTC/)).toBeTruthy();
    const frame = within(issue).getByTitle("Preview of this week's newsletter");
    expect(frame.tagName).toBe('IFRAME');
    expect(frame.getAttribute('sandbox')).toBe('');
    expect(frame.getAttribute('src')).toMatch(/^\/api\/v1\/organiser\/newsletter\/preview\?week=2027-W09/);
    expect(within(issue).getByText('Plain text')).toBeTruthy();

    await userEvent.click(within(issue).getByRole('button', { name: 'Hold' }));
    const hold = screen.getByRole('dialog', { name: "Hold this week's issue?" });
    await userEvent.type(within(hold).getByLabelText('Reason (for the audit trail)'), 'a wrong figure');
    await userEvent.click(within(hold).getByRole('button', { name: 'Hold' }));
    await waitFor(() =>
      expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/newsletter/hold', body: { week: '2027-W09', reason: 'a wrong figure' } }),
    );

    await userEvent.click(within(issue).getByRole('button', { name: 'Send now' }));
    const send = screen.getByRole('dialog', { name: "Send this week's issue now?" });
    await userEvent.type(within(send).getByLabelText('Reason (for the audit trail)'), 'Field Day news');
    await userEvent.click(within(send).getByRole('button', { name: 'Send now' }));
    await waitFor(() =>
      expect(api.calls).toContainEqual({
        method: 'POST',
        path: '/organiser/newsletter/send',
        body: { week: '2027-W09', reason: 'Field Day news', confirm: true },
      }),
    );
  });

  it('a held issue offers Release, and Send me a copy goes to your own address', async () => {
    const api = fakeApi(
      routes(
        { ...PREPARED, issue: { ...PREPARED.issue, state: 'held', heldBy: 'organiser:G4XYZ', reason: 'a wrong figure' } },
        { 'POST /organiser/newsletter/copy': () => ({ json: { status: 'ok' } }) },
      ),
    );
    render(<App />);
    const issue = await screen.findByRole('region', { name: "This week's issue" });
    expect(await within(issue).findByText('Held by G4XYZ: a wrong figure')).toBeTruthy();
    expect(within(issue).getByRole('button', { name: 'Release' })).toBeTruthy();
    await userEvent.click(within(issue).getByRole('button', { name: 'Send me a copy' }));
    expect(await within(issue).findByText('A copy is on its way to your own address.')).toBeTruthy();
    expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/newsletter/copy', body: { week: '2027-W09' } });
  });
});
