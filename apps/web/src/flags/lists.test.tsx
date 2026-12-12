/** 028 T015 (US1): flags beside the names in the grid, "What you need next" and the rules page's countries. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const me = {
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
};
const grid = (flags: boolean) => ({
  board: 'overall',
  columns: [],
  entities: [
    { id: 'DL', label: 'Germany', ...(flags ? { flag: 'de' } : {}), done: true, worked: [] },
    { id: 'GM/s', label: 'Shetland Islands', ...(flags ? { flag: 'gb-sct' } : {}), done: false, worked: [] },
  ],
  validSetSize: 2,
  workedCount: 1,
  listable: true,
});
const entrant = (flags: boolean) => ({
  'GET /contests/wae-2027/entrants/G4OED': () => ({
    json: { callsign: 'G4OED', group: null, contest: { id: 'wae-2027', title: 'Worked All Europe 2027' }, boards: [], grid: grid(flags), map: null },
  }),
  'GET /contests/wae-2027/me/next': () => ({ json: { items: [{ label: 'Shetland Islands', ...(flags ? { flag: 'gb-sct' } : {}), holders: 3 }] } }),
});
const flagsIn = (el: HTMLElement) => [...el.querySelectorAll('img.flag')].map((i) => i.getAttribute('src'));

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('the entrant page', () => {
  it('shows a decorative flag before each country in the grid and the "next" list', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/entrants/G4OED');
    fakeApi({ ...me, ...entrant(true) });
    render(<App />);
    const table = await screen.findByRole('table', { name: /progress/ });
    expect(flagsIn(table)).toEqual(['/flags/de.png', '/flags/gb-sct.png']);
    // Decorative: the row header's name is the country name alone.
    expect(within(table).getByRole('rowheader', { name: 'Germany' })).toBeTruthy();
    const item = await screen.findByText(/Shetland Islands/, { selector: 'li' });
    expect(flagsIn(item)).toEqual(['/flags/gb-sct.png']);
    expect(item.querySelector('img')!.getAttribute('alt')).toBe('');
  });

  it('shows no flags when the contest does not count countries', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/entrants/G4OED');
    fakeApi({ ...me, ...entrant(false) });
    render(<App />);
    await screen.findByText(/Shetland Islands/, { selector: 'li' });
    expect(document.querySelectorAll('img.flag')).toHaveLength(0);
  });
});

describe('the rules page', () => {
  const rules = (countries?: { id: string; name: string; flag: string }[]) => ({
    'GET /contests/wae-2027': () => ({
      json: {
        id: 'wae-2027',
        title: 'Worked All Europe 2027',
        tagline: null,
        status: 'open',
        startsAt: '2027-01-01T00:00:00Z',
        endsAt: '2027-12-01T00:00:00Z',
        uploadsCloseAt: '2027-12-05T00:00:00Z',
        rule: 'Anyone may enter.',
        entrants: 0,
        boards: [],
      },
    }),
    'GET /contests/wae-2027/rules': () => ({ json: { title: 'Worked All Europe 2027', sections: [], ...(countries ? { countries } : {}) } }),
  });
  const few = [
    { id: 'G', name: 'England', flag: 'gb-eng' },
    { id: 'DL', name: 'Germany', flag: 'de' },
  ];

  it('lists the countries that count with their flags, open when the list is short', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/rules');
    fakeApi({ ...me, ...rules(few) });
    render(<App />);
    const summary = await screen.findByText('The 2 countries that count');
    const details = summary.closest('details')!;
    expect(details.open).toBe(true);
    expect(
      within(details)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['England', 'Germany']);
    expect(flagsIn(details)).toEqual(['/flags/gb-eng.png', '/flags/de.png']);
  });

  it('starts a long list closed', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/rules');
    const many = Array.from({ length: 21 }, (_, i) => ({ id: `X${i}`, name: `Country ${i}`, flag: 'xx' }));
    fakeApi({ ...me, ...rules(many) });
    render(<App />);
    expect((await screen.findByText('The 21 countries that count')).closest('details')!.open).toBe(false);
  });

  it('has no list for a contest that counts something else', async () => {
    window.history.replaceState(null, '', '/contests/wae-2027/rules');
    fakeApi({ ...me, ...rules() });
    render(<App />);
    await screen.findByRole('heading', { name: 'Worked All Europe 2027', level: 1 });
    expect(screen.queryByText(/countries that count/)).toBeNull();
  });
});
