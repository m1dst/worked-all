/** 030 T022 (contracts/ui.md "Members"; US3): filters, sorting, statuses, quiet days and the download. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const iso = (d: string) => new Date(d).toISOString();
const MEMBERS = {
  quietDays: 30,
  schemes: [
    { id: 'a', title: 'Alpha' },
    { id: 'b', title: 'Bravo' },
  ],
  members: [
    { callsign: 'G4AAA', aliases: ['M7AAA'], schemes: ['a', 'b'], status: 'active', lastUploadAt: iso('2027-12-01T10:00:00Z'), uploads: 7 },
    { callsign: 'G4BBB', aliases: [], schemes: ['a'], status: 'quiet', lastUploadAt: iso('2027-10-22T10:00:00Z'), uploads: 2 },
    { callsign: 'G4CCC', aliases: [], schemes: ['b'], status: 'never', lastUploadAt: null, uploads: 0, enteredAt: iso('2027-11-20T10:00:00Z') },
    { callsign: 'G4DDD', status: 'unregistered' },
  ],
};

beforeEach(() => {
  window.scrollTo = () => {};
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-12-02T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(extra = {}) {
  let quiet = 30;
  const api = fakeApi({
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
    'GET /me/roles': () => ({ json: { organiser: true, waiting: 0 } }),
    'GET /organiser/activity/members': () => ({ json: { ...MEMBERS, quietDays: quiet } }),
    'POST /organiser/activity/settings': (body) => {
      quiet = (body as { quietDays: number }).quietDays;
      return { json: { quietDays: quiet } };
    },
    'POST /organiser/activity/members.csv': () => ({ json: 'callsign\r\n', headers: { 'Content-Type': 'text/csv; charset=utf-8' } }),
    ...extra,
  });
  window.history.replaceState(null, '', '/organiser/activity/members');
  render(<App />);
  return api;
}

const calls = async () => {
  const table = await screen.findByRole('table');
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((r) => r.querySelector('th')!.firstChild!.textContent);
};

describe('the member list', () => {
  it('shows statuses in words, aliases under the callsign, and the last upload with how long ago', async () => {
    open();
    const table = await screen.findByRole('table');
    const row = (call: string) => within(table).getByText(call).closest('tr')!;
    expect(row('G4AAA').textContent).toContain('M7AAA');
    expect(row('G4AAA').textContent).toContain('Active');
    expect(row('G4BBB').textContent).toContain('Gone quiet');
    expect(row('G4BBB').textContent).toContain('41 days ago');
    expect(row('G4CCC').textContent).toContain('Entered, never uploaded');
    expect(row('G4CCC').textContent).toContain('entered 20 Nov 2027');
    expect(row('G4DDD').textContent).toContain('Not registered');
    expect(screen.getByRole('status').textContent).toBe('4 members shown');
  });

  it('filters by status and by scheme, announcing the count', async () => {
    open();
    await screen.findByRole('table');
    const statuses = screen.getByRole('group', { name: 'Status' });
    await userEvent.click(within(statuses).getByRole('checkbox', { name: 'Active' }));
    await userEvent.click(within(statuses).getByRole('checkbox', { name: 'Not registered' }));
    expect(await calls()).toEqual(['G4BBB', 'G4CCC']);
    expect(screen.getByRole('status').textContent).toBe('2 members shown');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Scheme' }), 'b');
    expect(await calls()).toEqual(['G4CCC']);
    expect(screen.getByRole('status').textContent).toBe('1 member shown');
  });

  it('sorts by last upload', async () => {
    open();
    await screen.findByRole('table');
    const header = screen.getByRole('columnheader', { name: /Last upload/ });
    await userEvent.click(within(header).getByRole('button'));
    expect(header.getAttribute('aria-sort')).toBe('descending');
    expect(await calls()).toEqual(['G4AAA', 'G4BBB', 'G4CCC', 'G4DDD']);
    await userEvent.click(within(header).getByRole('button'));
    expect(header.getAttribute('aria-sort')).toBe('ascending');
    expect((await calls()).slice(0, 2)).toEqual(['G4BBB', 'G4AAA']);
  });

  it('changes the quiet days with a reason, then reloads', async () => {
    const api = open();
    await screen.findByRole('table');
    expect(screen.getByText(/Gone quiet after 30 days/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    const days = screen.getByRole('spinbutton', { name: /Days/ });
    await userEvent.clear(days);
    await userEvent.type(days, '45');
    await userEvent.type(screen.getByRole('textbox', { name: /Reason/ }), 'a slow winter');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Gone quiet after 45 days/)).toBeTruthy();
    expect(api.calls.find((c) => c.method === 'POST')).toEqual({
      method: 'POST',
      path: '/organiser/activity/settings',
      body: { quietDays: 45, reason: 'a slow winter' },
    });
  });

  it('downloads the rows shown as CSV, saying the download is recorded', async () => {
    const created = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: created, revokeObjectURL: () => {} }));
    const api = open();
    await screen.findByRole('table');
    expect(screen.getByText('Downloads are recorded in the audit log.')).toBeTruthy();
    await userEvent.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('checkbox', { name: 'Active' }));
    await userEvent.click(screen.getByRole('button', { name: 'Download as CSV' }));
    await waitFor(() => expect(created).toHaveBeenCalled());
    expect(api.calls.find((c) => c.path === '/organiser/activity/members.csv')!.body).toEqual({ status: ['quiet', 'never', 'unregistered'] });
  });
});
