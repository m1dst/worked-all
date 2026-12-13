/** 030 T018 (contracts/ui.md "Overview" schemes table, "Scheme page"; US2). */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';
import { ACTIVITY } from './fixtures.js';

const SCHEMES = [
  { id: 'a', title: 'Alpha', status: 'open', entrants: 10, uploaded: 8, neverUploaded: 2, uploads30: 5, accepted30: 300, trend: [1, 2, 2] },
  { id: 'b', title: 'Bravo', status: 'open', entrants: 30, uploaded: 20, neverUploaded: 10, uploads30: 40, accepted30: 100, trend: [10, 20, 10] },
  { id: 'c', title: 'Charlie', status: 'open', entrants: 20, uploaded: 19, neverUploaded: 1, uploads30: 12, accepted30: 900, trend: [4, 4, 4] },
];
const SCHEME = {
  ...SCHEMES[1],
  weeks: [
    { week: '2027-W47', uploads: 20, uploaders: 9, accepted: 60, removed: 1, hand: 0, improved: 7 },
    { week: '2027-W48', uploads: 10, uploaders: 6, accepted: 40, removed: 0, hand: 2, improved: 4 },
  ],
};

beforeEach(() => {
  window.scrollTo = () => {};
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-12-02T12:00:00Z') });
});
afterEach(() => vi.useRealTimers());

let nearly: unknown = { kind: 'none', items: [] };
const open = (path: string) => {
  fakeApi({
    'GET /organiser/activity/schemes/b/nearly': () => ({ json: nearly }),
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
    'GET /me/roles': () => ({ json: { organiser: true, waiting: 0 } }),
    'GET /organiser/activity': () => ({ json: { ...ACTIVITY, schemes: SCHEMES } }),
    'GET /organiser/activity/schemes/b': () => ({ json: SCHEME }),
  });
  window.history.replaceState(null, '', path);
  render(<App />);
};

const titles = (table: HTMLElement) =>
  within(table)
    .getAllByRole('link')
    .map((a) => a.textContent);

describe('the schemes table', () => {
  it('sorts by each column, saying which with aria-sort', async () => {
    open('/organiser/activity');
    const region = await screen.findByRole('region', { name: 'Schemes' });
    const table = within(region).getAllByRole('table')[0]!;
    expect(titles(table)).toEqual(['Alpha', 'Bravo', 'Charlie']);
    const header = (name: RegExp) => within(table).getByRole('columnheader', { name });
    await userEvent.click(within(header(/Uploads, last 30 days/)).getByRole('button'));
    expect(titles(table)).toEqual(['Bravo', 'Charlie', 'Alpha']);
    expect(header(/Uploads, last 30 days/).getAttribute('aria-sort')).toBe('descending');
    expect(header(/^Scheme/).getAttribute('aria-sort')).toBeNull();
    await userEvent.click(within(header(/Uploads, last 30 days/)).getByRole('button'));
    expect(header(/Uploads, last 30 days/).getAttribute('aria-sort')).toBe('ascending');
    expect(titles(table)).toEqual(['Alpha', 'Charlie', 'Bravo']);
    await userEvent.click(within(header(/Contacts, last 30 days/)).getByRole('button'));
    expect(titles(table)).toEqual(['Charlie', 'Alpha', 'Bravo']);
    await userEvent.click(within(header(/Never uploaded/)).getByRole('button'));
    expect(titles(table)).toEqual(['Bravo', 'Alpha', 'Charlie']);
    expect(within(table).getByRole('link', { name: 'Bravo' }).getAttribute('href')).toBe('/organiser/activity/schemes/b');
  });

  it('draws each trend as a decorative sparkline, with its numbers in text', async () => {
    open('/organiser/activity');
    const region = await screen.findByRole('region', { name: 'Schemes' });
    const row = within(region).getByRole('link', { name: 'Bravo' }).closest('tr')!;
    expect(row.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(within(row).getByText('Uploads each week: 10, 20, 10')).toBeTruthy();
  });
});

describe('the scheme page', () => {
  it('gives its figures and a grouped weekly chart with a table version', async () => {
    open('/organiser/activity/schemes/b');
    expect(await screen.findByRole('heading', { level: 1, name: 'Bravo' })).toBeTruthy();
    const figures = screen.getByRole('region', { name: 'This scheme' });
    expect(within(figures).getByText('Entrants').closest('div')!.textContent).toContain('30');
    const chart = screen.getByRole('region', { name: 'Each week' });
    expect(chart.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(chart.querySelectorAll('svg g.activity-group').length).toBe(2);
    const rows = within(within(chart).getByRole('table')).getAllByRole('row');
    expect(rows.map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent))).toEqual([
      ['Week of', 'Uploads', 'Members uploading', 'Contacts accepted', 'Scores went up', 'Contacts removed', 'Added by hand'],
      ['22 Nov 2027', '20', '9', '60', '7', '1', '0'],
      ['29 Nov 2027', '10', '6', '40', '4', '0', '2'],
    ]);
  });
});

describe('Nearly there', () => {
  it('lists who needs 1 or 2 more, and what', async () => {
    nearly = {
      kind: 'sets',
      items: [
        { callsign: 'G4ACA', target: 'All counties', needed: 1, missing: [{ label: 'Rutland' }] },
        {
          callsign: 'G4BBB',
          target: 'All countries',
          needed: 2,
          missing: [
            { label: 'Iceland', flag: '🇮🇸' },
            { label: 'Malta', flag: '🇲🇹' },
          ],
        },
      ],
    };
    open('/organiser/activity/schemes/b');
    const region = await screen.findByRole('region', { name: 'Nearly there' });
    const items = await within(region).findAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([
      'G4ACA needs 1 more for All counties: Rutland',
      'G4BBB needs 2 more for All countries: 🇮🇸Iceland, 🇲🇹Malta',
    ]);
  });

  it('says when there is nothing to show, and when no one is close yet', async () => {
    nearly = { kind: 'none', items: [] };
    open('/organiser/activity/schemes/b');
    expect(await screen.findByText('Nothing to show for this scheme: it has no complete-the-set bonus or bingo card.')).toBeTruthy();
  });

  it('says when no one is within 2 yet', async () => {
    nearly = { kind: 'sets', items: [] };
    open('/organiser/activity/schemes/b');
    expect(await screen.findByText('No one is within 2 yet.')).toBeTruthy();
  });
});
