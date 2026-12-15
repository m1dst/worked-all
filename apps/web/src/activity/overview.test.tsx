/** 030 T014 (contracts/ui.md "Overview"; FR-007): the Activity overview. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';
import { ACTIVITY } from './fixtures.js';
import { changeText } from './Overview.js';

beforeEach(() => {
  window.scrollTo = () => {};
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-12-02T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const routes = (activity: unknown = ACTIVITY) => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
  'GET /me/roles': () => ({ json: { organiser: true, waiting: 0 } }),
  'GET /organiser/activity': () => ({ json: activity }),
});

const open = (path = '/organiser/activity') => {
  window.history.replaceState(null, '', path);
  render(<App />);
};

describe('changeText', () => {
  it('says the change in words, with the figures', () => {
    expect(changeText(40, 52)).toBe('Up 12 on last week (40 → 52)');
    expect(changeText(52, 40)).toBe('Down 12 on last week (52 → 40)');
    expect(changeText(7, 7)).toBe('The same as last week (7)');
  });
});

describe('the Activity overview', () => {
  it('gives every figure with a sentence saying what it counts', async () => {
    fakeApi(routes());
    open();
    const figures = await screen.findByRole('region', { name: 'This season' });
    const term = (name: RegExp) => within(figures).getByText(name).closest('div')!;
    expect(term(/^Members taking part$/).textContent).toContain('41');
    expect(term(/^Members taking part$/).textContent).toContain('Members with an entry in an open scheme');
    expect(term(/^Uploaded in the last 7 days$/).textContent).toContain('23');
    expect(term(/^Uploaded in the last 7 days$/).textContent).toContain('since 25 Nov 2027');
    expect(term(/^Uploaded in the last 30 days$/).textContent).toContain('35');
    expect(term(/^Entered, never uploaded$/).textContent).toContain('6');
    expect(term(/^New members this month$/).textContent).toContain('3');
    expect(term(/^Uploads this week, so far$/).textContent).toContain('Up 12 on last week (40 → 52)');
    expect(term(/^Contacts accepted this week, so far$/).textContent).toContain('The same as last week (900)');
    expect(screen.getByText('Open schemes: Worked All Europe 2027')).toBeTruthy();
  });

  it('labels the most recent season when none is open', async () => {
    fakeApi(routes({ ...ACTIVITY, season: { ...ACTIVITY.season, kind: 'recent', endedAt: '2027-12-01T00:00:00Z' } }));
    open();
    expect(await screen.findByText('The most recent season, ended 1 December 2027')).toBeTruthy();
  });

  it('draws the weekly chart with a summary and the same figures as a table', async () => {
    fakeApi(routes());
    open();
    const chart = await screen.findByRole('region', { name: 'Uploads each week' });
    expect(within(chart).getByText('104 uploads over 3 weeks; the busiest was the week of 29 Nov 2027, with 52.')).toBeTruthy();
    expect(chart.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(chart.querySelectorAll('svg rect.activity-bar').length).toBe(3);
    expect(within(chart).getByText('Show as a table').tagName).toBe('SUMMARY');
    const rows = within(within(chart).getByRole('table')).getAllByRole('row');
    expect(rows.map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent))).toEqual([
      ['Week of', 'Uploads', 'Members uploading', 'Contacts accepted', 'Contacts removed', 'Added by hand'],
      ['15 Nov 2027', '12', '8', '300', '2', '1'],
      ['22 Nov 2027', '40', '20', '900', '0', '0'],
      ['29 Nov 2027', '52', '23', '900', '5', '4'],
    ]);
  });

  it('shows the Free plan card, marking paused days in words, with a table version', async () => {
    fakeApi(routes());
    open();
    const card = await screen.findByRole('region', { name: 'Free plan' });
    expect(within(card).getByText('Today: 18,400 of 70,000 rows (26%) before uploads pause. Resets at 00:00 UTC.')).toBeTruthy();
    expect(within(card).getByText('Uploads paused on 1 of the last 3 days: 1 Dec 2027.')).toBeTruthy();
    expect(card.querySelectorAll('svg rect.activity-bar--paused').length).toBe(1);
    const rows = within(within(card).getByRole('table')).getAllByRole('row');
    expect(rows.map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent))).toEqual([
      ['Day', 'Rows written', 'Uploads'],
      ['30 Nov 2027', '12,000', 'open'],
      ['1 Dec 2027', '70,004', 'paused'],
      ['2 Dec 2027', '18,400', 'open'],
    ]);
  });

  it('is linked from the Organiser overview', async () => {
    fakeApi({
      ...routes(),
      'GET /organiser': () => ({
        json: {
          waiting: [],
          notices: [],
          organisers: [],
          you: { callsign: 'G4OED', email: null, emailStatus: null },
          email: { available: false },
          contests: [],
        },
      }),
      'GET /organiser/aliases': () => ({ json: { requests: [] } }),
      'GET /organiser/members/held': () => ({ json: { runs: [] } }),
      'GET /organiser/avatars': () => ({ json: { waiting: [] } }),
    });
    open('/organiser');
    expect((await screen.findByRole('link', { name: 'See the activity' })).getAttribute('href')).toBe('/organiser/activity');
  });

  it('tells anyone else the page is for organisers', async () => {
    fakeApi({ ...routes(), 'GET /organiser/activity': () => ({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'Not found.' } } }) });
    open();
    expect(await screen.findByText(/This page is for the club's organisers/)).toBeTruthy();
  });
});
