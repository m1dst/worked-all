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
  // 031
  'GET /organiser/newsletter': () => ({
    json: {
      email: { available: false },
      address: { set: false, masked: null, status: null },
      quiet: 'skip',
      note: null,
      noteWeek: '2027-W02',
      issue: null,
      last: null,
      nextSend: '2027-01-11T07:00:00Z',
    },
  }),
  ...extra,
});

describe('Organiser', () => {
  it('shows the header link with the count in its name', async () => {
    fakeApi(routes());
    render(<App />);
    const link = await screen.findByRole('link', { name: /^Organiser\s*2\s*waiting$/ });
    expect(link.getAttribute('href')).toBe('/organiser');
  });

  it('has an Accounts card linking to the accounts list (038)', async () => {
    fakeApi(routes());
    render(<App />);
    const card = await screen.findByRole('region', { name: 'Accounts' });
    expect(within(card).getByText('Everyone who has registered, and suspending or deleting an account.')).toBeTruthy();
    expect(within(card).getByRole('link', { name: 'Open accounts' }).getAttribute('href')).toBe('/organiser/accounts');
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

describe('Photos waiting (027 US5)', () => {
  const photos = (extra = {}) =>
    routes({
      'GET /organiser/avatars': () => ({ json: { waiting: [{ id: 12, callsign: 'M0BBB', submittedAt: '2027-01-10T12:00:00Z' }] } }),
      ...extra,
    });

  it('shows each waiting photo large, from the organiser address, with who sent it and when', async () => {
    fakeApi(photos());
    render(<App />);
    const section = await screen.findByRole('region', { name: /Photos waiting/ });
    const img = await within(section).findByRole('img', { name: 'Photo sent by M0BBB' });
    expect(img.getAttribute('src')).toBe('/api/v1/organiser/avatars/12/image?size=large');
    expect(within(section).getByText(/^Sent /)).toBeTruthy();
    expect(section.id).toBe('avatars');
  });

  it('approves a photo, and shows the message when it was already decided', async () => {
    let decided = false;
    const api = fakeApi(
      photos({
        'POST /organiser/avatars/12/approve': () => {
          if (decided) return apiError(409, 'AVATAR_DECIDED', 'That photo has already been decided or replaced.');
          decided = true;
          return { json: { callsign: 'M0BBB', version: 13 } };
        },
      }),
    );
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: "Approve M0BBB's photo" }));
    expect(await screen.findByText("M0BBB's photo is approved and now shows across the site.")).toBeTruthy();
    expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/avatars/12/approve', body: {} });
    await userEvent.click(screen.getByRole('button', { name: "Approve M0BBB's photo" }));
    expect(await screen.findByText('That photo has already been decided or replaced.')).toBeTruthy();
  });

  it('rejects with a required reason the entrant will see', async () => {
    const api = fakeApi(photos({ 'POST /organiser/avatars/12/reject': () => ({ json: { callsign: 'M0BBB' } }) }));
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: "Reject M0BBB's photo" }));
    const dialog = screen.getByRole('dialog', { name: "Reject M0BBB's photo?" });
    expect(within(dialog).getByText(/sees your reason/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(within(dialog).getByText('Give a reason; it goes in the audit trail.')).toBeTruthy();
    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'Please use a photo of yourself.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() =>
      expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/avatars/12/reject', body: { reason: 'Please use a photo of yourself.' } }),
    );
    expect(await screen.findByText("M0BBB's photo was rejected; they'll see your reason.")).toBeTruthy();
  });

  it('removes a photo by callsign with a reason', async () => {
    const api = fakeApi(photos({ 'POST /organiser/avatars/remove': () => ({ json: { callsign: 'M0CCC' } }) }));
    render(<App />);
    const section = await screen.findByRole('region', { name: /Photos waiting/ });
    const open = within(section).getByRole('button', { name: 'Remove photo' }) as HTMLButtonElement;
    expect(open.disabled).toBe(true);
    await userEvent.type(within(section).getByLabelText('Callsign whose photo to remove'), 'm0ccc');
    await userEvent.click(open);
    const dialog = screen.getByRole('dialog', { name: "Remove M0CCC's photo?" });
    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'Not a photo of you.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove photo' }));
    await waitFor(() =>
      expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/avatars/remove', body: { callsign: 'm0ccc', reason: 'Not a photo of you.' } }),
    );
    expect(await screen.findByText("M0CCC's photo was removed; they'll see your reason.")).toBeTruthy();
  });
});

describe('Contact downloads (035 US2)', () => {
  const view = (state: 'on' | 'off') => ({
    ...OVERVIEW,
    contactDownloads: { state, changedAt: state === 'off' ? '2027-01-10T12:00:00Z' : null, today: { downloads: 4, rowsRead: 12345, stopAt: 1_000_000 } },
  });

  it("shows the state and today's use, and switches off with a reason", async () => {
    let state: 'on' | 'off' = 'on';
    const api = fakeApi(
      routes({
        'GET /organiser': () => ({ json: view(state) }),
        'POST /organiser/downloads/contacts': () => {
          state = 'off';
          return { json: { contactDownloads: 'off' } };
        },
      }),
    );
    render(<App />);
    const section = (await screen.findByRole('heading', { name: 'Contact downloads' })).closest('section')!;
    expect(within(section).getByText('On')).toBeTruthy();
    expect(within(section).getByText('Today: 4 downloads · 12,345 of 1,000,000 rows read')).toBeTruthy();
    await userEvent.click(within(section).getByRole('button', { name: 'Switch off' }));
    const dialog = screen.getByRole('dialog', { name: 'Switch contact downloads off?' });
    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'one member is hammering it');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Switch off' }));
    await waitFor(() =>
      expect(api.calls).toContainEqual({
        method: 'POST',
        path: '/organiser/downloads/contacts',
        body: { enabled: false, reason: 'one member is hammering it' },
      }),
    );
    expect(await screen.findByText('Off')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Switch on' })).toBeTruthy();
  });
});
