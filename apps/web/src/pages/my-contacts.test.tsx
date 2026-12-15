/** 005 T047 (US5): my contacts (table, filter, paging, explanations as text) and the account's uploads. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const signedIn = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }) };
const contact = (i: number, counted: boolean) => ({
  fingerprint: `G4OED|DL${i}AA|20270301T1200${String(i).padStart(2, '0')}|20m|CW`,
  workedCall: `DL${i}AA`,
  qsoAt: Date.UTC(2027, 2, 1, 12) / 1000 + i,
  band: '20m',
  mode: 'CW',
  handEntered: i === 2,
  missing: i === 3 ? [{ field: 'county', label: 'County' }] : [],
  explanations: [
    counted
      ? { board: 'overall', outcome: 'counted', code: 'COUNTED', message: 'Counts: Germany 20m CW, 1 point.', credit: { label: 'Germany 20m CW', points: 1 } }
      : {
          board: 'overall',
          outcome: 'not-counted',
          code: 'ALREADY_CREDITED',
          message: 'Already credited: Germany 20m CW was first worked with DL0AA on 1 Mar 2027 12:00 UTC.',
        },
  ],
});

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('/contests/:id/my-contacts', () => {
  it('shows a letter-scored contact as its tiles with its bonus badge, not the letter sum (owner, 2026-12-14)', async () => {
    window.history.replaceState(null, '', '/contests/scrabble-2027/my-contacts');
    const c = {
      ...contact(0, true),
      workedCall: 'K1ABC',
      explanations: [
        {
          board: 'year',
          outcome: 'counted',
          code: 'COUNTED',
          message: 'Counts: K1ABC · 2027-03-05, 39 points: K 5 + 1 1 + A 1 + B 3 + C 3 = 13 × 3 (Friday at five) = 39.',
          credit: { label: 'K1ABC · 2027-03-05', points: 39, letters: { times: 3, bonus: 'Friday at five' } },
        },
      ],
    };
    fakeApi({
      ...signedIn,
      'GET /contests/scrabble-2027/me/contacts': () => ({
        json: { contacts: [c], next: null, boards: [{ id: 'year', title: 'The year' }], tiles: { values: { K: 5, A: 1, B: 3, C: 3 }, digits: 'face' } },
      }),
    });
    render(<App />);
    const table = await screen.findByRole('table', { name: 'Your contacts and whether each counts' });
    const row = within(table).getAllByRole('row')[1]!;
    expect(row.querySelectorAll('.tile')).toHaveLength(5);
    expect(row.querySelector('.bonus-badge')?.textContent).toBe('×3');
    expect(within(row).getByText('Friday at five')).toBeTruthy();
    expect(within(row).queryByText('How?')).toBeNull();
    expect(within(row).queryByText(/K 5 \+ 1 1/)).toBeNull();
  });

  it('shows each contact’s result in words, filters and pages', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/my-contacts');
    const api = fakeApi({
      ...signedIn,
      'GET /contests/wae-2027/me/contacts': (_b, url) => {
        const f = url.searchParams.get('filter');
        if (url.searchParams.get('cursor')) return { json: { contacts: [contact(5, true)], next: null } };
        if (f === 'not-counted') return { json: { contacts: [contact(1, false)], next: null } };
        return { json: { contacts: [contact(0, true), contact(1, false), contact(2, true), contact(3, false)], next: 'c1' } };
      },
    });
    const user = userEvent.setup();
    render(<App />);
    const table = await screen.findByRole('table', { name: 'Your contacts and whether each counts' });
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    // 2026-12-14: a Points column, a short result, and the detail behind How?
    expect(within(table).getByRole('columnheader', { name: 'Points' })).toBeTruthy();
    const first = within(table).getAllByRole('row')[1]!;
    expect(within(first).getByRole('cell', { name: '1' })).toBeTruthy();
    expect(within(first).getByText('How?')).toBeTruthy();
    expect(within(table).getAllByText('Counted: Germany 20m CW, 1 point.').length).toBe(2);
    const second = within(table).getAllByRole('row')[2]!;
    expect(within(second).getByRole('cell', { name: '–' })).toBeTruthy();
    expect(within(second).getByText(/Not counted: Germany 20m CW was first worked with DL0AA/)).toBeTruthy();
    expect(within(second).queryByText('How?')).toBeNull();
    expect(within(table).getByText('(added by hand)')).toBeTruthy();
    expect(within(table).getByLabelText('Add county')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(6));
    expect(api.calls.at(-1)!.path).toBe('/contests/wae-2027/me/contacts');

    await user.click(screen.getByRole('radio', { name: 'Not counted' }));
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(2));
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});

describe('023: secret bonuses in your contacts', () => {
  it('say "secret bonus" before the reveal and name the rule after it, as the site explains them', async () => {
    window.history.replaceState(null, '', '/contests/scrabble-2027/my-contacts');
    const k1 = (message: string, secret: object) => ({
      ...contact(0, true),
      workedCall: 'K1ABC',
      explanations: [{ board: 'jan', outcome: 'counted', code: 'COUNTED', message, secret }],
    });
    let revealed = false;
    fakeApi({
      ...signedIn,
      'GET /contests/scrabble-2027/me/contacts': () => ({
        json: {
          contacts: [
            revealed
              ? k1('Counts: K1ABC, 39 points: K 5 + 1 1 + A 1 + B 3 + C 3 = 13 × 3 (Friday at five: Fridays from 17:00 to 17:59 UTC) = 39.', {
                  times: 3,
                  revealed: true,
                  label: 'Friday at five',
                  description: 'Fridays from 17:00 to 17:59 UTC',
                })
              : k1('Counts: K1ABC, 39 points: K 5 + 1 1 + A 1 + B 3 + C 3 = 13 × 3 (secret bonus) = 39.', { times: 3, revealed: false }),
          ],
          next: null,
        },
      }),
    });
    const first = render(<App />);
    expect(await screen.findByText('Counted: K1ABC, 39 points: K 5 + 1 1 + A 1 + B 3 + C 3 = 13 × 3 (secret bonus) = 39.')).toBeTruthy();
    first.unmount();
    revealed = true;
    render(<App />);
    expect(await screen.findByText(/× 3 \(Friday at five: Fridays from 17:00 to 17:59 UTC\) = 39\.$/)).toBeTruthy();
  });
});

describe('account uploads', () => {
  it('lists the latest uploads with their counts', async () => {
    window.history.replaceState(null, '', '/account');
    fakeApi({
      ...signedIn,
      'GET /me': () => ({ json: { principal: PRINCIPAL, aliases: [], aliasRequests: [], entries: [], sessions: [] } }),
      'GET /me/imports': () => ({
        json: {
          imports: [
            {
              id: 'a',
              mode: 'replace',
              status: 'completed',
              source: 'log.adi',
              recordsReceived: 1180,
              recordsAccepted: 0,
              recordsDuplicate: 1180,
              recordsRejected: 0,
              recordsRemoved: 20,
              scopes: ['wae-2027'],
              createdAt: '2027-12-02T13:00:00Z',
            },
            {
              id: 'b',
              mode: 'merge',
              status: 'completed',
              source: 'hand',
              recordsReceived: 1,
              recordsAccepted: 1,
              recordsDuplicate: 0,
              recordsRejected: 0,
              recordsRemoved: 0,
              scopes: [],
              createdAt: '2027-12-02T12:30:00Z',
            },
          ],
        },
      }),
    });
    render(<App />);
    const table = await screen.findByRole('table', { name: 'Your last 2 uploads' });
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1]!).getByText('Replace (wae-2027)')).toBeTruthy();
    expect(within(rows[1]!).getByText('20')).toBeTruthy();
    expect(within(rows[2]!).getByText('Added by hand')).toBeTruthy();
  });
});
