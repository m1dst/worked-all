/** 006 T023 (US3): the entrant page, grid and map, public and own. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';
import { locatorBox } from '../public/map.js';

const me = (signedIn: boolean) => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: signedIn, principal: signedIn ? PRINCIPAL : null } }),
});
const VIEW = {
  callsign: 'G4OED',
  group: 'SWINDON',
  contest: { id: 'wae-2027', title: 'Worked All Europe 2027' },
  boards: [{ id: 'overall', title: 'Overall', rank: 2, total: 41, breakdown: { VOICE: 30, CW: 11 }, entrants: 12 }],
  grid: {
    board: 'overall',
    columns: ['20m · CW', '40m · Voice'],
    entities: [
      { id: 'DL', label: 'Germany', done: true, worked: ['20m · CW'] },
      { id: 'C3', label: 'Andorra', done: false, worked: [] },
    ],
    validSetSize: 73,
    workedCount: 41,
    listable: true,
  },
  map: {
    kind: 'country',
    points: [
      { id: 'DL', label: 'Germany', lat: 51, lon: 10, worked: true },
      { id: 'C3', label: 'Andorra', lat: 42.5, lon: 1.5, worked: false },
    ],
  },
};
const routes = (signedIn: boolean) => ({
  ...me(signedIn),
  'GET /contests/wae-2027/entrants/G4OED': () => ({ json: VIEW }),
  'GET /contests/wae-2027/me/next': () => ({ json: { items: [{ label: 'Andorra', holders: 7 }] } }),
});

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/contests/wae-2027/entrants/G4OED');
});
afterEach(() => vi.unstubAllGlobals());

describe('Entrant page', () => {
  it('visitors see the score card, grid with text alternatives and map, but no own sections', async () => {
    fakeApi(routes(false));
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'G4OED', level: 1 })).toBeTruthy();
    expect(screen.getByText('41')).toBeTruthy();
    const grid = screen.getByRole('table', { name: /G4OED's progress: 41 of 73 worked/ });
    expect(within(grid).getByText('Germany, 20m · CW: worked')).toBeTruthy();
    expect(within(grid).getByText('Andorra, 40m · Voice: needed')).toBeTruthy();
    const map = screen.getByRole('img', { name: /G4OED's Worked All Europe 2027 map/ });
    expect(map.querySelector('desc')?.textContent).toBe('1 of 2 worked');
    expect(screen.queryByRole('heading', { name: 'What you need next' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Your contacts' })).toBeNull();
  });

  it('the entrant sees "What you need next" and "Your contacts" on their own page', async () => {
    fakeApi(routes(true));
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'What you need next' })).toBeTruthy();
    expect(await screen.findByText(/Andorra/, { selector: 'li' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Your contacts' }).getAttribute('href')).toBe('/contests/wae-2027/my-contacts');
  });

  it('Maidenhead boxes', () => {
    expect(locatorBox('IO91')).toEqual({ lon: -2, lat: 51, w: 2, h: 1 });
    expect(locatorBox('JO')).toEqual({ lon: 0, lat: 50, w: 20, h: 10 });
    expect(locatorBox('ZZ99')).toBeNull();
  });
});

describe('ordinal', () => {
  it('handles teens and twenties', async () => {
    const { ordinal } = await import('./Entrant.js');
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '101st',
      '111th',
    ]);
  });
});
