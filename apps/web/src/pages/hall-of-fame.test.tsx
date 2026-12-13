/** 006 T029 and T033 (US4, US5): the Hall of Fame, an archived scheme, and Help. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { Winners } from './HallOfFame.js';
import { CONFIG, fakeApi } from '../test-api.js';

const signedOut = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: false, principal: null } }) };
const HOF = {
  years: [
    { year: 2027, schemes: [{ kind: 'site', id: 'wae-2027', title: 'Worked All Europe 2027', status: 'In progress' }] },
    {
      year: 2015,
      schemes: [
        { kind: 'archive', id: 'wac-2015', title: 'Worked All Countries 2015', winners: [{ table: '100W category', callsigns: ['G0ZAA'], flags: ['gb-eng'] }] },
      ],
    },
  ],
};
const SCHEME = {
  id: 'wac-2015',
  title: 'Worked All Countries 2015',
  year: 2015,
  startsOn: null,
  endsOn: null,
  sourceUrl: 'https://example.test/results/wac-2015',
  note: null,
  tables: [{ title: '100W category', columns: ['Club'], rows: [{ place: 1, callsign: 'G0ZAA', flag: 'gb-eng', score: '212', extra: ['Swindon'] }] }],
};

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('Hall of Fame', () => {
  it('reads a tie as "A and B", each flag kept with its callsign (owner, 2026-12-13)', () => {
    const { container } = render(
      <Winners
        winners={[
          { table: 'March winner', callsigns: ['G0ZAA', 'M0ZBB'], flags: ['gb-eng', 'gb-eng'] },
          { table: 'October winner', callsigns: ['G0ZAA', 'M0ZBB', '2E0ZCC'] },
        ]}
      />,
    );
    const items = container.querySelectorAll('li');
    expect(items[0]!.textContent).toMatch(/March winner: G0ZAA and M0ZBB$/);
    expect(items[1]!.textContent).toMatch(/October winner: G0ZAA, M0ZBB and 2E0ZCC$/);
    expect(items[0]!.querySelectorAll('.winners__call')).toHaveLength(2);
    expect(within(items[0]!.querySelectorAll<HTMLElement>('.winners__call')[1]!).getByRole('link', { name: /M0ZBB/ })).toBeTruthy();
  });

  it('lists years with winners and site contests by state', async () => {
    window.history.replaceState(null, '', '/hall-of-fame');
    fakeApi({ ...signedOut, 'GET /hall-of-fame': () => ({ json: HOF }) });
    render(<App />);
    expect(await screen.findByRole('heading', { name: '2015', level: 2 })).toBeTruthy();
    expect(screen.getByText('In progress')).toBeTruthy();
    const winner = screen.getByRole('link', { name: 'G0ZAA on QRZ.com (opens in a new tab)' });
    expect(winner.closest('li')!.textContent).toBe(' 100W category: G0ZAA');
    expect(winner.getAttribute('href')).toBe('https://www.qrz.com/db/G0ZAA'); // 021: winners link to QRZ.com
    expect(winner.closest('li')!.querySelector('img.flag')!.getAttribute('src')).toBe('/flags/gb-eng.png'); // past winners have flags too
    expect(screen.getByRole('link', { name: 'Worked All Countries 2015' }).getAttribute('href')).toBe('/hall-of-fame/wac-2015');
  });

  it('an archived scheme says it is shown as published, links the original, and shows the table', async () => {
    window.history.replaceState(null, '', '/hall-of-fame/wac-2015');
    fakeApi({ ...signedOut, 'GET /hall-of-fame/wac-2015': () => ({ json: SCHEME }) });
    render(<App />);
    expect(await screen.findByText(/Shown as published at the time; not re-scored\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'The original results' }).getAttribute('href')).toBe('https://example.test/results/wac-2015');
    const t = screen.getByRole('table', { name: '100W category' });
    expect(within(t).getByRole('columnheader', { name: 'Club' })).toBeTruthy();
    expect(within(t).getByText('Swindon')).toBeTruthy();
    // 021: the banner gives the year; each callsign links to QRZ.com; first place carries the cup and "Winner".
    expect(screen.getByText('2015 · shown as published at the time')).toBeTruthy();
    expect(within(t).getAllByRole('link', { name: /on QRZ\.com/ }).length).toBeGreaterThan(0);
    expect(within(t).getAllByText(/winner/).length).toBeGreaterThan(0);
    expect(screen.getByText(/^(Overall winner|Winner)$/, { selector: '.chip' })).toBeTruthy(); // 021: the league key
    // Every past callsign has its flag, worked out from the callsign (owner, 2026-12-13).
    expect([...t.querySelectorAll('img.flag')].map((i) => i.getAttribute('src'))).toEqual(['/flags/gb-eng.png']);
  });
});

describe('Help', () => {
  it('has a table of contents, every logger, the station rules and FAQs', async () => {
    window.history.replaceState(null, '', '/help');
    fakeApi(signedOut);
    render(<App />);
    const toc = await screen.findByRole('navigation', { name: 'On this page' });
    for (const a of within(toc).getAllByRole('link')) expect(document.getElementById(a.getAttribute('href')!.slice(1))).toBeTruthy();
    for (const l of ['Log4OM', 'N1MM Logger+', 'Logger32', 'MacLoggerDX', 'WSJT-X and JTDX', 'HRD Logbook', 'QRZ.com logbook'])
      expect(screen.getByRole('heading', { name: l, level: 3 })).toBeTruthy();
    expect(screen.getByText(/STATION_CALLSIGN/)).toBeTruthy();
    expect(screen.getByText(/OPERATOR/)).toBeTruthy();
    expect(screen.getByText(/the contact is taken to be yours/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: "Why didn't a contact count?" })).toBeTruthy();
  });
});
