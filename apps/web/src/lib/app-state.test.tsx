/** 040 US3 (research R2): a key remembered under the old primary is relabelled to the new one. */
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, KEY, PRINCIPAL } from '../test-api.js';
import { keyStore } from './site.js';

beforeEach(() => {
  window.localStorage.clear();
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/');
});
afterEach(() => vi.unstubAllGlobals());

function start(principal: Omit<typeof PRINCIPAL, 'aliases'> & { aliases: string[] }) {
  fakeApi({
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: { authenticated: true, principal } }),
    'GET /me/roles': () => ({ json: { organiser: false } }),
    'GET /contests': () => ({ json: [] }),
  });
  render(<App />);
}

describe('the remembered key after a primary switch', () => {
  it('is relabelled to the new primary, with the same key', async () => {
    keyStore.remember('2E0WHQ', KEY);
    start({ ...PRINCIPAL, callsign: 'M9WHQ', aliases: ['2E0WHQ'] });
    await waitFor(() => expect(keyStore.load()).toEqual({ callsign: 'M9WHQ', accessKey: KEY }));
  });

  it('is left alone when it already matches, or names a callsign that is not this account’s', async () => {
    keyStore.remember('G4OED', KEY);
    start({ ...PRINCIPAL, aliases: [] });
    await screen.findAllByRole('navigation');
    expect(keyStore.load()).toEqual({ callsign: 'G4OED', accessKey: KEY });
    window.localStorage.clear();
  });

  it('is not taken over by another account signed in on the device', async () => {
    keyStore.remember('M1DST', KEY);
    start({ ...PRINCIPAL, callsign: 'M9WHQ', aliases: ['2E0WHQ'] });
    await screen.findAllByRole('navigation');
    expect(keyStore.load()).toEqual({ callsign: 'M1DST', accessKey: KEY });
  });
});
