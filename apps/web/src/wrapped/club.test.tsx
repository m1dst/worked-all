/** 029 T034 (US5, FR-016): the club's year. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi } from '../test-api.js';

const FIGURES = {
  v: 1,
  members: 12,
  contacts: 40646,
  countries: 87,
  points: [
    ['F', 46, 2],
    ['JA', 36, 138],
  ],
  topMonth: 7,
  bands: [
    ['40m', 10000],
    ['20m', 30000],
    ['2m', 646],
  ],
  modes: { cw: 10000, phone: 20000, digital: 10646, other: 0 },
  publicMembers: ['G4WRA', 'M0ABC'],
};
const base = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) };

describe("the club's year", () => {
  beforeEach(() => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })));
  afterEach(() => vi.unstubAllGlobals());

  it('totals, the map, bands and modes, and links to public members', async () => {
    fakeApi({
      ...base,
      'GET /wrapped/2026': () => ({
        json: { status: 'ok', year: 2026, period: { from: 1, to: 2 }, club: { name: 'Test Club', logoUrl: null }, figures: FIGURES },
      }),
    });
    window.history.pushState(null, '', '/wrapped/2026');
    render(<App />);
    const region = await screen.findByRole('region', { name: "Test Club's 2026 on the air" });
    expect(region.textContent).toContain('40,646');
    expect(region.textContent).toContain('12 members');
    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(region.textContent).toContain('87 countries');
    expect(region.querySelector('.wrap-map-worked')).toBeTruthy();
    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(region.textContent).toContain('July');
    expect(within(screen.getByRole('table', { name: 'Contacts per band' })).getByRole('row', { name: /20m 30,000/ })).toBeTruthy();
    expect(region.textContent).toContain('Phone 49%');
    fireEvent.keyDown(region, { key: 'End' });
    const links = within(screen.getByRole('list', { name: 'Members who shared their year' })).getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['G4WRA', '/wrapped/2026/G4WRA'],
      ['M0ABC', '/wrapped/2026/M0ABC'],
    ]);
  });

  it('nothing to see when there is no club card', async () => {
    fakeApi({ ...base, 'GET /wrapped/2026': () => ({ json: { status: 'none', year: 2026 } }) });
    window.history.pushState(null, '', '/wrapped/2026');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Nothing to see here' })).toBeTruthy();
  });
});
