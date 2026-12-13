/** 030 T014 (contracts/ui.md "Overview"; FR-007): the Activity overview. */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';
import { changeText } from './Overview.js';

export const ACTIVITY = {
  season: { kind: 'open', schemes: [{ id: 'wae-2027', title: 'Worked All Europe 2027', status: 'open' }] },
  quietDays: 30,
  headline: {
    takingPart: 41,
    uploaded7: 23,
    uploaded30: 35,
    enteredNeverUploaded: 6,
    newMembersThisMonth: 3,
    thisWeek: { week: '2027-W48', uploads: 52, accepted: 900 },
    lastWeek: { week: '2027-W47', uploads: 40, accepted: 900 },
  },
  weeks: [
    { week: '2027-W46', uploads: 12, uploaders: 8, accepted: 300, removed: 2, hand: 1 },
    { week: '2027-W47', uploads: 40, uploaders: 20, accepted: 900, removed: 0, hand: 0 },
    { week: '2027-W48', uploads: 52, uploaders: 23, accepted: 900, removed: 5, hand: 4 },
  ],
  schemes: [
    {
      id: 'wae-2027',
      title: 'Worked All Europe 2027',
      status: 'open',
      entrants: 41,
      uploaded: 35,
      neverUploaded: 6,
      uploads30: 104,
      accepted30: 2100,
      trend: [12, 40, 52],
    },
  ],
  usage: { today: { rowsWritten: 18_400, stopAt: 70_000, resetsAt: '2027-12-03T00:00:00Z' }, days: [] },
};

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
    expect((await screen.findByRole('link', { name: 'Activity' })).getAttribute('href')).toBe('/organiser/activity');
  });

  it('tells anyone else the page is for organisers', async () => {
    fakeApi({ ...routes(), 'GET /organiser/activity': () => ({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'Not found.' } } }) });
    open();
    expect(await screen.findByText(/This page is for the club's organisers/)).toBeTruthy();
  });
});
