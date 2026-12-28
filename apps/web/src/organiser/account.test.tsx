/** 038 (contracts/ui.md "One account"): the account page's sections (US2), actions (US3–US5) and dialogs. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

describe('deleting an account (US4)', () => {
  it('explains what goes, names the contests, and needs the callsign typed', async () => {
    let deleted = false;
    const api = openAccount(
      () =>
        deleted
          ? detail({
              account: { status: 'deleted' },
              history: [{ at: '2027-12-21T10:00:00Z', action: 'entrant.delete', by: 'G4OED', reason: 'asked by email' }],
              actions: {
                suspend: { allowed: false, why: 'already_deleted' },
                restore: { allowed: false, why: 'already_deleted' },
                delete: { allowed: false, why: 'already_deleted' },
              },
            })
          : detail({
              deletion: {
                rescored: [{ id: 'wac-2027', title: 'Worked All Counties 2027', status: 'open' }],
                withdrawn: [{ id: 'wac-2028', title: 'Draft 2028' }],
                kept: [{ id: 'wac-2026', title: 'Worked All Counties 2026' }],
              },
            }),
      {
        'POST /organiser/accounts/G4ABC/delete': () => {
          deleted = true;
          return { json: { callsign: 'G4ABC', status: 'deleted', rescored: ['wac-2027'] } };
        },
      },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
    const dialog = screen.getByRole('dialog', { name: "Delete G4ABC's account?" });
    expect(dialog.textContent).toContain(
      'This removes their sign-in, uploaded contacts, photos, Bingo cards, Year on the Air, QRZ links and records, activity summary, aliases and alias requests, and any organiser role.',
    );
    expect(dialog.textContent).toContain('Their entries in these contests are withdrawn and the contests rescored without them: Worked All Counties 2027.');
    expect(dialog.textContent).toContain('Their entries in these contests that have not opened are withdrawn: Draft 2028.');
    expect(dialog.textContent).toContain('Final results stay as published: Worked All Counties 2026.');
    expect(dialog.textContent).toContain('The callsign stays reserved. Only a recovery code can restore it.');

    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'asked by email');
    await userEvent.type(within(dialog).getByLabelText('Type G4ABC to confirm'), 'G4ABD');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete account' }));
    expect(within(dialog).getByText('Type G4ABC to confirm.')).toBeTruthy();
    expect(api.calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.clear(within(dialog).getByLabelText('Type G4ABC to confirm'));
    await userEvent.type(within(dialog).getByLabelText('Type G4ABC to confirm'), 'g4abc');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete account' }));
    await waitFor(() =>
      expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/accounts/G4ABC/delete', body: { confirm: 'g4abc', reason: 'asked by email' } }),
    );
    expect(await screen.findByText("G4ABC's account is deleted.")).toBeTruthy();
    const actions = screen.getByRole('region', { name: 'Actions' });
    expect(actions.textContent).toContain('Deleted on 21 Dec 2027 by G4OED: asked by email. The callsign stays reserved.');
    expect(within(actions).getByRole('link', { name: 'Issue a recovery code to restore it' }).getAttribute('href')).toBe('/organiser#recovery');
    expect(within(actions).queryByRole('button')).toBeNull();
  });

  it('leaves out the contest lines when there are none, and shows a refusal inside the dialog', async () => {
    openAccount(() => detail({ deletion: { rescored: [], withdrawn: [], kept: [] } }), {
      'POST /organiser/accounts/G4ABC/delete': () =>
        apiError(409, 'ORGANISER_REFUSED', 'G4ABC is an organiser. Remove the organiser role first, on the organiser page.', { reason: 'target_organiser' }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
    const dialog = screen.getByRole('dialog', { name: "Delete G4ABC's account?" });
    expect(dialog.textContent).not.toContain('rescored');
    expect(dialog.textContent).not.toContain('Final results');
    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'r');
    await userEvent.type(within(dialog).getByLabelText('Type G4ABC to confirm'), 'G4ABC');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete account' }));
    expect(await within(dialog).findByText(/Remove the organiser role first/)).toBeTruthy();
  });
});

describe("organisers' own accounts (US5)", () => {
  const refusedAll = (why: 'self' | 'target_organiser') =>
    ({
      suspend: { allowed: false, why },
      restore: { allowed: false, why: why === 'self' ? 'self' : 'not_suspended' },
      delete: { allowed: false, why },
    }) as AccountDetail['actions'];

  it('on your own account: no buttons, and a link to your account page', async () => {
    openAccount(() => detail({ account: { you: true, organiser: true }, actions: refusedAll('self') }));
    const actions = await screen.findByRole('region', { name: 'Actions' });
    expect(actions.textContent).toContain('This is your account. To delete it, use your account page.');
    expect(within(actions).getByRole('link', { name: 'your account page' }).getAttribute('href')).toBe('/account');
    expect(within(actions).queryByRole('button')).toBeNull();
  });

  it("on another organiser's account: no buttons, and where to remove the role", async () => {
    openAccount(() => detail({ account: { organiser: true }, actions: refusedAll('target_organiser') }));
    const actions = await screen.findByRole('region', { name: 'Actions' });
    expect(actions.textContent).toContain('G4ABC is an organiser. Remove the organiser role first, on the organiser page.');
    expect(within(actions).getByRole('link', { name: 'the organiser page' }).getAttribute('href')).toBe('/organiser#organisers');
    expect(within(actions).queryByRole('button')).toBeNull();
  });
});

describe('suspend and restore (US3)', () => {
  it('suspends with a reason, explaining what it does, then offers Restore', async () => {
    let suspended = false;
    const api = openAccount(
      () =>
        suspended
          ? detail({
              account: { status: 'suspended' },
              actions: { suspend: { allowed: false, why: 'not_active' }, restore: { allowed: true }, delete: { allowed: true } },
            })
          : detail(),
      {
        'POST /organiser/accounts/G4ABC/suspend': () => {
          suspended = true;
          return { json: { callsign: 'G4ABC', status: 'suspended' } };
        },
        'POST /organiser/accounts/G4ABC/restore': () => ({ json: { callsign: 'G4ABC', status: 'active' } }),
      },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Suspend' }));
    const dialog = screen.getByRole('dialog', { name: 'Suspend G4ABC?' });
    expect(dialog.textContent).toContain(
      "They'll be signed out everywhere and can't sign in, recover their account or upload until it's restored. Their standings don't change.",
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(within(dialog).getByText('Give a reason; it goes in the audit trail.')).toBeTruthy();
    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'logs under review');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    await waitFor(() => expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/accounts/G4ABC/suspend', body: { reason: 'logs under review' } }));
    expect(await screen.findByText("G4ABC's account is suspended.")).toBeTruthy();

    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    const restore = screen.getByRole('dialog', { name: 'Restore G4ABC?' });
    expect(restore.textContent).toContain('They can sign in again with their existing key.');
    await userEvent.type(within(restore).getByLabelText('Reason (for the audit trail)'), 'sorted out');
    await userEvent.click(within(restore).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/accounts/G4ABC/restore', body: { reason: 'sorted out' } }));
  });

  it('a suspended organiser can be restored here, but not deleted', async () => {
    openAccount(() =>
      detail({
        account: { status: 'suspended', organiser: true },
        actions: { suspend: { allowed: false, why: 'not_active' }, restore: { allowed: true }, delete: { allowed: false, why: 'target_organiser' } },
      }),
    );
    const actions = await screen.findByRole('region', { name: 'Actions' });
    expect(within(actions).getByRole('button', { name: 'Restore' })).toBeTruthy();
    expect(within(actions).queryByRole('button', { name: 'Delete account' })).toBeNull();
    expect(actions.textContent).toContain('Remove the organiser role first');
  });
});

describe('040: making an alias the main callsign (US2)', () => {
  it('offers it beside each approved alias only, needs a reason, then shows the new main callsign', async () => {
    let switched = false;
    const api = openAccount(
      () =>
        switched
          ? detail({
              account: { callsign: 'G4ABD' },
              aliases: [
                { callsign: 'G4ABC', status: 'approved' },
                { callsign: 'G4ABE', status: 'revoked' },
              ],
              history: [{ at: '2027-12-21T10:00:00Z', action: 'entrant.primary', by: 'G4OED', reason: 'licence upgrade' }],
            })
          : detail(),
      {
        'POST /organiser/accounts/G4ABC/primary': () => {
          switched = true;
          return { json: { callsign: 'G4ABD', aliases: ['G4ABC'] } };
        },
      },
    );
    const aliases = await screen.findByRole('region', { name: 'Aliases' });
    const buttons = within(aliases).getAllByRole('button', { name: /^Make main callsign/ });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toContain('G4ABD');
    await userEvent.click(buttons[0]!);
    const dialog = screen.getByRole('dialog', { name: 'Make G4ABD the main callsign?' });
    expect(dialog.textContent).toContain('G4ABD will show instead of G4ABC');
    expect(dialog.textContent).toContain('G4ABC stays as an approved alias and still signs in');
    expect(dialog.textContent).toContain('They will see a notice with your reason');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Make G4ABD the main callsign' }));
    expect(within(dialog).getByText('Give a reason; it goes in the audit trail.')).toBeTruthy();
    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'licence upgrade');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Make G4ABD the main callsign' }));
    await waitFor(() =>
      expect(api.calls).toContainEqual({ method: 'POST', path: '/organiser/accounts/G4ABC/primary', body: { callsign: 'G4ABD', reason: 'licence upgrade' } }),
    );
    expect(await screen.findByText('G4ABD is now the main callsign; G4ABC is an alias.')).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 1, name: /G4ABD/ })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'History' }).textContent).toContain('Main callsign changed by G4OED');
  });

  it('offers nothing on a deleted account', async () => {
    openAccount(() => detail({ account: { status: 'deleted' } }));
    await screen.findByRole('region', { name: 'Aliases' });
    expect(screen.queryByRole('button', { name: /^Make main callsign/ })).toBeNull();
  });
});
