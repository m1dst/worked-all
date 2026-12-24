/** 004 T075 (US7 AS1–AS2; FR-029, FR-030; research R13): the account page. */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

// 027 T019: the photo is encoded in the browser; here the encoder gives fixed renditions.
vi.mock('../avatar/encode.js', () => ({
  renditions: vi.fn(async () => ({ type: 'image/webp', large: 'data:image/webp;base64,TEFSR0U=', small: 'data:image/webp;base64,U01BTEw=' })),
}));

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

  it('explains each upload table heading in a tip (owner, 2026-12-12)', async () => {
    fakeApi(
      routes({
        'GET /me/imports': () => ({
          json: {
            imports: [
              {
                id: 'i1',
                mode: 'merge',
                status: 'completed',
                source: null,
                recordsReceived: 3,
                recordsAccepted: 2,
                recordsDuplicate: 1,
                recordsRejected: 0,
                recordsRemoved: 0,
                scopes: [],
                createdAt: '2027-01-02T03:04:05Z',
              },
            ],
          },
        }),
      }),
    );
    render(<App />);
    const table = await screen.findByRole('table', { name: /Your last 1 uploads/ });
    const heads = [...table.querySelectorAll('thead th')];
    expect(heads.map((th) => th.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('When (UTC)'), expect.stringContaining('Already held'), expect.stringContaining('Removed')]),
    );
    for (const th of heads) {
      const btn = th.querySelector('button[aria-describedby]');
      expect(btn, th.textContent ?? '').not.toBeNull();
      expect(document.getElementById(btn!.getAttribute('aria-describedby')!)?.textContent).toBeTruthy();
    }
  });

  it('shows every item the site holds, and offers the data download', async () => {
    fakeApi(routes());
    render(<App />);
    expect(await screen.findByRole('heading', { level: 2, name: 'G4OED' })).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === 'LI' && /^M7OED\s*linked(Make this my main callsign|$)/.test(el.textContent ?? ''))).toBeTruthy();
    expect(screen.getByText(/GB2OED: Waiting for the organiser/)).toBeTruthy();
    expect(screen.getByText('Worked All Europe 2027')).toBeTruthy();
    const club = screen.getByText('Club');
    expect(club.tagName).toBe('DT');
    expect(club.nextElementSibling?.textContent).toBe('ANDOVER');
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

describe('Your photo (027 US2)', () => {
  const photo = () => new File([new Uint8Array([0xff, 0xd8, 0xff])], 'me.jpg', { type: 'image/jpeg' });
  beforeEach(() => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 800, height: 600, close: () => {} })),
    );
    HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];
  });

  it('shows the badge when there is no photo, and offers to choose one', async () => {
    fakeApi(routes());
    render(<App />);
    const section = (await screen.findByRole('heading', { level: 2, name: 'Your photo' })).closest('section')!;
    expect(within(section).getByText(/the site shows your badge/)).toBeTruthy();
    const input = within(section).getByLabelText('Choose a photo') as HTMLInputElement;
    expect(input.type).toBe('file');
    expect(input.accept).toBe('image/png,image/jpeg,image/webp,image/*');
  });

  it('refuses files over 25 MB and files that are not pictures, in plain words', async () => {
    fakeApi(routes());
    const user = userEvent.setup({ applyAccept: false });
    render(<App />);
    const input = await screen.findByLabelText('Choose a photo');
    const huge = photo();
    Object.defineProperty(huge, 'size', { value: 26 * 1024 * 1024 });
    await user.upload(input, huge);
    expect(await screen.findByText(/larger than 25 MB/)).toBeTruthy();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => Promise.reject(new Error('bad'))),
    );
    await user.upload(input, new File(['%PDF-1.4'], 'doc.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText(/couldn't be opened as a picture/)).toBeTruthy();
  });

  it('previews both sizes; Cancel stores nothing', async () => {
    const { calls } = fakeApi(routes());
    const user = userEvent.setup();
    render(<App />);
    await user.upload(await screen.findByLabelText('Choose a photo'), photo());
    expect(await screen.findByRole('img', { name: 'As on your entrant page' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'As beside your callsign' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('img', { name: 'As on your entrant page' })).toBeNull();
    expect(screen.getByLabelText('Choose a photo')).toBeTruthy();
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
  });

  it('saves both renditions, then shows the photo waiting, which can be withdrawn', async () => {
    let waiting: { id: number; submittedAt: string } | null = null;
    const { calls } = fakeApi(
      routes({
        'GET /me': () => ({ json: { ...ME, avatar: { approved: null, waiting, notice: null } } }),
        'POST /me/avatar': () => {
          waiting = { id: 7, submittedAt: '2027-01-10T12:05:00Z' };
          return { status: 201, json: { waiting } };
        },
        'POST /me/avatar/withdraw': () => {
          waiting = null;
          return { json: { ok: true } };
        },
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.upload(await screen.findByLabelText('Choose a photo'), photo());
    await user.click(await screen.findByRole('button', { name: 'Save photo' }));
    expect(await screen.findByText(/waiting for an organiser to approve it/)).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST' && c.path === '/me/avatar')?.body).toEqual({
      large: 'data:image/webp;base64,TEFSR0U=',
      small: 'data:image/webp;base64,U01BTEw=',
    });
    const img = await screen.findByRole('img', { name: 'Your new photo, waiting for approval' });
    expect(img.getAttribute('src')).toBe('/api/v1/me/avatar/waiting?size=large&id=7');
    await user.click(screen.getByRole('button', { name: 'Withdraw this photo' }));
    expect(await screen.findByText('Your waiting photo has been withdrawn.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('img', { name: 'Your new photo, waiting for approval' })).toBeNull());
  });

  it("shows an organiser's rejection with its reason, which can be dismissed", async () => {
    let notice: { kind: string; reason: string; at: string } | null = {
      kind: 'rejected',
      reason: 'Please use a photo of yourself.',
      at: '2027-01-10T13:00:00Z',
    };
    const { calls } = fakeApi(
      routes({
        'GET /me': () => ({ json: { ...ME, avatar: { approved: null, waiting: null, notice } } }),
        'POST /me/avatar/notice/dismiss': () => {
          notice = null;
          return { json: { ok: true } };
        },
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText(/An organiser rejected your photo on .*: Please use a photo of yourself\./)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByText(/An organiser rejected your photo/)).toBeNull());
    expect(calls).toContainEqual({ method: 'POST', path: '/me/avatar/notice/dismiss', body: {} });
  });

  it('says when an organiser removed the photo', async () => {
    fakeApi(
      routes({
        'GET /me': () => ({
          json: { ...ME, avatar: { approved: null, waiting: null, notice: { kind: 'removed', reason: 'Not you.', at: '2027-01-10T13:00:00Z' } } },
        }),
      }),
    );
    render(<App />);
    expect(await screen.findByText(/An organiser removed your photo on .*: Not you\./)).toBeTruthy();
  });

  it('with a photo: offers Change photo, and Remove photo after a confirmation; the header avatar follows', async () => {
    let approved: number | null = 5;
    const { calls } = fakeApi(
      routes({
        'GET /me': () => ({ json: { ...ME, avatar: { approved, waiting: null, notice: null } } }),
        'GET /me/roles': () => ({ json: { organiser: false, avatar: approved } }),
        'POST /me/avatar/remove': () => {
          approved = null;
          return { json: { ok: true } };
        },
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByLabelText('Change photo')).toBeTruthy();
    expect(screen.getByText(/This is your photo/)).toBeTruthy();
    const headerPhoto = () => document.querySelector('header img.avatar');
    await waitFor(() => expect(headerPhoto()?.getAttribute('src')).toBe('/api/v1/avatars/G4OED?v=5&size=small'));

    await user.click(screen.getByRole('button', { name: 'Remove photo' }));
    const confirm = screen.getByRole('group', { name: 'Remove your photo?' });
    await user.click(within(confirm).getByRole('button', { name: 'Keep it' }));
    expect(calls.filter((c) => c.path === '/me/avatar/remove')).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Remove photo' }));
    await user.click(within(screen.getByRole('group', { name: 'Remove your photo?' })).getByRole('button', { name: 'Yes, remove it' }));
    expect(await screen.findByText('Your photo has been removed. Your badge shows instead.')).toBeTruthy();
    expect(calls).toContainEqual({ method: 'POST', path: '/me/avatar/remove', body: {} });
    expect(screen.queryByRole('button', { name: 'Remove photo' })).toBeNull();
    expect(screen.getByLabelText('Choose a photo')).toBeTruthy();
    await waitFor(() => expect(headerPhoto()).toBeNull());
  });

  it("shows the server's refusal and keeps the editor open", async () => {
    fakeApi(
      routes({
        'POST /me/avatar': () => apiError(429, 'RATE_LIMITED', "You've saved 10 photos today. Try again tomorrow."),
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.upload(await screen.findByLabelText('Choose a photo'), photo());
    await user.click(await screen.findByRole('button', { name: 'Save photo' }));
    expect(await screen.findByText(/saved 10 photos today/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save photo' })).toBeTruthy();
  });
});

describe('032: QRZ logbooks', () => {
  const T = Date.UTC(2027, 2, 1, 9, 30) / 1000;
  const LINK = {
    id: 7,
    callsign: 'G4OED',
    storage: 'site',
    keyTail: '3F9A',
    maxLogid: 40,
    firstFrom: '2027-01-01',
    lastPullAt: T,
    lastOutcome: 'ok',
    lastAdded: 12,
    lastChanged: 1,
    paused: null,
    nextDueAt: T + 86_400,
    pulling: false,
  };
  const overview = (links: object[], pulls: object[] = []) => ({
    json: {
      siteKeys: true,
      callsigns: [
        { callsign: 'G4OED', kind: 'registered' },
        { callsign: 'M7OED', kind: 'alias' },
      ],
      links,
      pulls,
    },
  });
  const section = async () => within(await screen.findByRole('region', { name: 'QRZ logbooks' }));

  it('shows each logbook, its last and next pull and recent pulls, and pulls now', async () => {
    const api = fakeApi(
      routes({
        'GET /me/qrz': () => overview([LINK], [{ at: T, callsign: 'G4OED', trigger: 'schedule', added: 12, changed: 1, removed: 0, outcome: 'ok' }]),
        'POST /me/qrz/links/7/pull': () => ({ status: 202, json: { pulling: true, added: 3 } }),
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    const s = await section();
    expect(await s.findByText('Kept on the site, ending …3F9A')).toBeTruthy();
    expect(s.getByText('1 Mar 2027, 09:30 UTC: 12 contacts added, 1 contact changed. Done.')).toBeTruthy();
    expect(s.getByText('2 Mar 2027, 09:30 UTC')).toBeTruthy();
    const row = within(s.getByRole('table')).getAllByRole('row')[1]!;
    expect(row.textContent).toBe('1 Mar 2027, 09:30 UTCG4OEDDaily121Done');
    await user.click(s.getByRole('button', { name: 'Pull now' }));
    expect(await s.findByText('Pulling G4OED: 3 contacts added so far.')).toBeTruthy();
    expect(api.calls.some((x) => x.method === 'POST' && x.path === '/me/qrz/links/7/pull')).toBe(true);
  });

  it('a refused key is paused in words, and giving it again sends it', async () => {
    const api = fakeApi(
      routes({
        'GET /me/qrz': () => overview([{ ...LINK, paused: 'refused', lastOutcome: 'refused' }]),
        'POST /me/qrz/links/7': () => ({ json: { link: LINK } }),
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    const s = await section();
    expect(await s.findByText(/Paused: QRZ refused the key/)).toBeTruthy();
    expect(s.queryByRole('button', { name: 'Pull now' })).toBeNull();
    await user.click(s.getByLabelText('Key for G4OED'));
    await user.paste('NEW1-2345-KEY9');
    await user.click(s.getByRole('button', { name: 'Use this key' }));
    await waitFor(() => expect(api.calls.find((x) => x.path === '/me/qrz/links/7' && x.method === 'POST')?.body).toEqual({ key: 'NEW1-2345-KEY9' }));
  });

  it('moves a device key to the site with the key, and removes a logbook and this browser’s copy', async () => {
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: 'ABCD-1234-EFGH-5678', lastLogid: 3, lastPullAt: null }));
    const device = { ...LINK, storage: 'device', keyTail: null, nextDueAt: null };
    const api = fakeApi(
      routes({
        'GET /me/qrz': () => overview([device]),
        'POST /me/qrz/links/7': () => ({ json: { link: LINK } }),
        'POST /me/qrz/links/7/remove': () => ({ json: { removed: true } }),
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    const s = await section();
    expect(await s.findByText('Kept on your device')).toBeTruthy();
    expect(s.queryByText('Next pull')).toBeNull();
    await user.click(s.getByRole('button', { name: 'Keep the key on the site instead' }));
    await user.click(s.getByLabelText('Key for G4OED'));
    await user.paste('ABCD-1234-EFGH-5678');
    await user.click(s.getByRole('button', { name: 'Keep on the site' }));
    await waitFor(() =>
      expect(api.calls.find((x) => x.path === '/me/qrz/links/7' && x.method === 'POST')?.body).toEqual({ storage: 'site', key: 'ABCD-1234-EFGH-5678' }),
    );
    expect(localStorage.getItem('wa.qrz.G4OED.7')).toBeNull();
    await user.click(s.getByRole('button', { name: 'Remove' }));
    expect(await s.findByText(/no longer linked/)).toBeTruthy();
  });

  it('a logbook paused for a callsign no longer held can be moved to one that is (US3)', async () => {
    const api = fakeApi(
      routes({
        'GET /me/qrz': () => overview([{ ...LINK, callsign: 'GB2OED', paused: 'alias' }]),
        'POST /me/qrz/links/7': () => ({ json: { link: LINK } }),
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    const s = await section();
    expect(await s.findByText(/Paused: GB2OED is no longer one of your callsigns/)).toBeTruthy();
    await user.selectOptions(s.getByLabelText('Move to'), 'M7OED');
    await user.click(s.getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(api.calls.find((x) => x.path === '/me/qrz/links/7' && x.method === 'POST')?.body).toEqual({ callsign: 'M7OED' }));
  });

  it('says how to link one when none is', async () => {
    fakeApi(routes({ 'GET /me/qrz': () => overview([]) }));
    render(<App />);
    const s = await section();
    expect((await s.findByRole('link', { name: 'Link one on the upload page' })).getAttribute('href')).toBe('/upload');
  });
});

describe('040: making another callsign the main one', () => {
  const ME2 = {
    ...ME,
    principal: { ...PRINCIPAL, aliases: ['M7OED'] },
    aliases: [
      { callsign: 'M7OED', status: 'approved' },
      { callsign: 'M3OED', status: 'revoked' },
    ],
    switchAllowedAt: null as string | null,
  };
  const switchRoutes = (extra = {}) => routes({ 'GET /me': () => ({ json: ME2 }), ...extra });

  it('offers it on each approved callsign only, and the confirmation says what happens', async () => {
    fakeApi(switchRoutes());
    const user = userEvent.setup();
    render(<App />);
    const buttons = await screen.findAllByRole('button', { name: /^Make this my main callsign/ });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toContain('M7OED');
    // GB2OED is only requested; M3OED is revoked: neither has the button.
    expect(screen.queryByRole('button', { name: /main callsign.*(GB2OED|M3OED)/ })).toBeNull();
    await user.click(buttons[0]!);
    const dialog = screen.getByRole('dialog', { name: 'Make M7OED your main callsign?' });
    const text = dialog.textContent!;
    expect(text).toContain('M7OED will show instead of G4OED');
    expect(text).toContain('G4OED stays as one of your other callsigns and still signs you in');
    expect(text).toContain('Published results keep the callsign they were published with');
    expect(text).toContain('change your main callsign again after 24 hours');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  });

  it('confirming switches and shows the new main callsign', async () => {
    let switched = false;
    const { calls } = fakeApi(
      switchRoutes({
        'POST /me/primary': () => {
          switched = true;
          return { json: { callsign: 'M7OED', aliases: ['G4OED'] } };
        },
        'GET /me': () => ({
          json: switched
            ? {
                ...ME2,
                principal: { ...PRINCIPAL, callsign: 'M7OED', aliases: ['G4OED'] },
                aliases: [{ callsign: 'G4OED', status: 'approved' }],
                switchAllowedAt: '2027-01-11T12:00:00Z',
              }
            : ME2,
        }),
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.click((await screen.findAllByRole('button', { name: /^Make this my main callsign/ }))[0]!);
    const dialog = screen.getByRole('dialog', { name: 'Make M7OED your main callsign?' });
    await user.click(within(dialog).getByRole('button', { name: 'Make M7OED my main callsign' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'M7OED' })).toBeTruthy();
    expect(screen.getByText('Your main callsign is now M7OED.')).toBeTruthy();
    expect(calls.find((c) => c.method === 'POST' && c.path === '/me/primary')!.body).toEqual({ callsign: 'M7OED' });
    // Inside the 24 hours the button is there but disabled, with the time.
    const again = screen.getByRole('button', { name: /^Make this my main callsign/ });
    expect((again as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/You can change your main callsign again at 11 Jan 2027, 12:00 UTC/)).toBeTruthy();
  });

  it('a SWITCH_TOO_SOON refusal disables the buttons with the time', async () => {
    fakeApi(
      switchRoutes({
        'POST /me/primary': () =>
          apiError(429, 'SWITCH_TOO_SOON', 'You changed your main callsign less than a day ago.', { allowedAt: '2027-01-11T09:30:00Z' }),
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.click((await screen.findAllByRole('button', { name: /^Make this my main callsign/ }))[0]!);
    const dialog = screen.getByRole('dialog', { name: 'Make M7OED your main callsign?' });
    await user.click(within(dialog).getByRole('button', { name: 'Make M7OED my main callsign' }));
    await waitFor(() => expect((screen.getByRole('button', { name: /^Make this my main callsign/ }) as HTMLButtonElement).disabled).toBe(true));
    expect(screen.getByText(/You can change your main callsign again at 11 Jan 2027, 09:30 UTC/)).toBeTruthy();
  });
});

describe('040: the notice after an organiser changes the main callsign (US2)', () => {
  const notice = { kind: 'primary-switched', from: 'G4OED', to: 'M7OED', reason: 'Licence upgrade, asked by email', at: 1_799_000_000 };

  it('says what changed and why, and dismisses', async () => {
    let shown = true;
    const { calls } = fakeApi(
      routes({
        'GET /me': () => ({ json: { ...ME, notice: shown ? notice : null } }),
        'POST /me/notices/dismiss': () => {
          shown = false;
          return { json: { ok: true } };
        },
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    expect(
      await screen.findByText('An organiser changed your main callsign from G4OED to M7OED: Licence upgrade, asked by email. Sign in with either.'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByText(/An organiser changed your main callsign/)).toBeNull());
    expect(calls.some((c) => c.method === 'POST' && c.path === '/me/notices/dismiss')).toBe(true);
  });

  it('shows nothing without a notice', async () => {
    fakeApi(routes({ 'GET /me': () => ({ json: { ...ME, notice: null } }) }));
    render(<App />);
    await screen.findByRole('heading', { level: 2, name: 'G4OED' });
    expect(screen.queryByText(/An organiser changed your main callsign/)).toBeNull();
  });
});
