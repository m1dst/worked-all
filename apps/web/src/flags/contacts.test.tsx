/** 028 T027 (US3): a Country column in My contacts, with the flag and name, or "Not recognised". */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const signedIn = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }) };
const contact = (call: string, country?: { name: string; flag: string } | null) => ({
  fingerprint: `G4OED|${call}|20270301T120000|20m|CW`,
  workedCall: call,
  qsoAt: Date.UTC(2027, 2, 1, 12) / 1000,
  band: '20m',
  mode: 'CW',
  handEntered: false,
  missing: [],
  explanations: [],
  ...(country === undefined ? {} : { country }),
});

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/contests/wae-2027/my-contacts');
});
afterEach(() => vi.unstubAllGlobals());

describe('My contacts', () => {
  it('shows a Country column after Callsign in a country contest', async () => {
    fakeApi({
      ...signedIn,
      'GET /contests/wae-2027/me/contacts': () => ({
        json: { contacts: [contact('DL1AB', { name: 'Germany', flag: 'de' }), contact('QQ9QQQ', null)], next: null, countryColumn: true },
      }),
    });
    render(<App />);
    const table = await screen.findByRole('table', { name: 'Your contacts and whether each counts' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent)[1],
    ).toBe('Country');
    const [, first, second] = within(table).getAllByRole('row');
    const cell = within(first!).getAllByRole('cell')[1]!;
    expect(cell.textContent).toBe('Germany');
    expect(cell.querySelector('img.flag')!.getAttribute('src')).toBe('/flags/de.png');
    expect(within(second!).getAllByRole('cell')[1]!.textContent).toBe('Not recognised');
  });

  it('has no Country column otherwise', async () => {
    fakeApi({ ...signedIn, 'GET /contests/wae-2027/me/contacts': () => ({ json: { contacts: [contact('IO91')], next: null } }) });
    render(<App />);
    const table = await screen.findByRole('table', { name: 'Your contacts and whether each counts' });
    expect(within(table).queryByRole('columnheader', { name: 'Country' })).toBeNull();
  });
});
