/** 023 T039: the secret-bonus verifier at /contests/:id/secrets (ADR-0024). */
import { fireEvent, render, screen } from '@testing-library/react';
import { secretFingerprint, type SecretRule } from '@worked-all/rules-engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';

const SALT = '0123456789abcdef0123456789abcdef';
const RULES: SecretRule[] = [
  { when: { weekday: { eq: 'FRI' }, hour: { eq: 17 } }, times: 3, label: 'Friday at five', description: 'Fridays from 17:00 to 17:59 UTC' },
];

async function routes(revealed: boolean, tamper = false) {
  const fingerprint = await secretFingerprint('secret-test', { scope: 'jan', salt: SALT, rules: RULES });
  const rules = tamper ? [{ ...RULES[0]!, times: 2 }] : RULES;
  return {
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
    'GET /contests/secret-test/secrets': () => ({
      json: {
        id: 'secret-test',
        title: 'Secret test',
        scopes: [{ scope: 'jan', title: 'January', fingerprint, revealsAt: '2027-03-05T00:00:00Z', revealed: revealed ? { salt: SALT, rules } : null }],
      },
    }),
  };
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/contests/secret-test/secrets');
});
afterEach(() => vi.unstubAllGlobals());

describe('the secret-bonus verifier', () => {
  it('before the reveal: the fingerprint and when the rules will be revealed, and no rule', async () => {
    fakeApi(await routes(false));
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Check the secret bonuses', level: 1 })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'January', level: 2 })).toBeTruthy();
    expect(screen.getByText(/Revealed when uploads close on 5 Mar 2027, 00:00 UTC/)).toBeTruthy();
    expect(screen.queryByText(/Friday at five/)).toBeNull();
  });

  it('after the reveal: the rules, and a check that says in words whether they match', async () => {
    fakeApi(await routes(true));
    render(<App />);
    expect(await screen.findByText('×3 Friday at five: Fridays from 17:00 to 17:59 UTC')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check January' }));
    expect((await screen.findByRole('status')).textContent).toContain('✓ These rules match the fingerprint published with the contest.');
  });

  it('says so when revealed rules do not match', async () => {
    fakeApi(await routes(true, true));
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Check January' }));
    expect((await screen.findByRole('status')).textContent).toContain('✗ These rules do not match the published fingerprint.');
  });
});
