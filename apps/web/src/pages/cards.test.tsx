/** 011 T029: the card verifier at /contests/:id/cards. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { bingoCard, bingoDefinition, type Contest } from '@worked-all/rules-engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import bingo2028 from '../../../../contests/presets/bingo-2028.json';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';

const MEMBERS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
];
const SEED = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';

async function sha256(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function routes(seed: string | null, fingerprintSeed = SEED) {
  const fingerprint = await sha256(`worked-all-bingo-seed|bingo-2028|${fingerprintSeed}|${JSON.stringify(MEMBERS)}`);
  return {
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }),
    'GET /contests/bingo-2028': () => ({ json: { id: 'bingo-2028', title: 'Callsign Bingo 2028' } }),
    'GET /contests/bingo-2028/cards': () => ({
      json: {
        id: 'bingo-2028',
        size: 5,
        freeCentre: true,
        diagonals: true,
        members: MEMBERS,
        fingerprint,
        publishedAt: '2028-01-02T09:00:00Z',
        seed,
        revealsAt: '2029-01-05T00:00:00Z',
      },
    }),
    'GET /contests/bingo-2028/document': () => ({ json: { id: 'bingo-2028', title: 'Callsign Bingo 2028', status: 'judging', rules: bingo2028 } }),
  };
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/contests/bingo-2028/cards');
});
afterEach(() => vi.unstubAllGlobals());

describe('the card verifier', () => {
  it('before the reveal: the fingerprint and when the seed will be revealed', async () => {
    fakeApi(await routes(null));
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Check the Bingo cards', level: 1 })).toBeTruthy();
    expect(await screen.findByText(/The seed is revealed when uploads close on 5 Jan 2029, 00:00 UTC/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Check the fingerprint' })).toBeNull();
  });

  it('after: "Check the fingerprint" says ✓ for the right seed', async () => {
    fakeApi(await routes(SEED));
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Check the fingerprint' }));
    expect((await screen.findByRole('status')).textContent).toBe('✓ The seed matches the fingerprint published on 2 Jan 2028, 09:00 UTC.');
  });

  it('and ✗ for a seed that does not match', async () => {
    fakeApi(await routes(SEED, 'f'.repeat(32)));
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Check the fingerprint' }));
    expect((await screen.findByRole('status')).textContent).toMatch(/^✗ The seed does not match/);
  });

  it('"Show a card" draws the card with the engine', async () => {
    fakeApi(await routes(SEED));
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Callsign'), { target: { value: 'g0tst' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show the card' }));
    const table = await screen.findByRole('table', { name: "G0TST's card" });
    const doc = bingo2028 as unknown as Contest;
    const expected = bingoCard(MEMBERS, { contest: doc, bingo: bingoDefinition(doc) }, SEED, 'G0TST');
    const cells = within(table)
      .getAllByRole('cell')
      .map((c) => c.textContent)
      .filter(Boolean);
    expect(cells).toEqual(expected.map((t) => (t === 'FREE' ? 'Free' : `${t} needed`)));
  });
});
