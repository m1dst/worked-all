/** 024 (contracts/ui.md): the organiser's contest page: check in the browser, save a draft, publish, finalising on the command line. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import monthly2028 from '../../../../contests/presets/monthly-2028.json';
import { App } from '../App.js';
import { funAwardsLine } from '../pages/OrganiserContest.js';
import { CONFIG, fakeApi, PRINCIPAL } from '../test-api.js';

const doc = { ...monthly2028, id: 'monthly-2099', title: 'Monthly 2099' };

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
});
afterEach(() => vi.unstubAllGlobals());

const routes = (extra = {}) => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
  'GET /me/roles': () => ({ json: { organiser: true, waiting: 0 } }),
  ...extra,
});

describe('OrganiserContest', () => {
  it('checks pasted rules in the browser and saves a valid file as a draft', async () => {
    window.history.replaceState(null, '', '/organiser/contests/new');
    const api = fakeApi(
      routes({
        'POST /organiser/contests/draft': () => ({ status: 201, json: { id: 'monthly-2099' } }),
        'GET /organiser/contests/monthly-2099': () => ({
          json: {
            id: 'monthly-2099',
            title: 'Monthly 2099',
            status: 'draft',
            rules: doc,
            rulesHash: 'h',
            next: null,
            due: [],
            adjustments: [],
            finalise: null,
          },
        }),
      }),
    );
    render(<App />);
    const box = await screen.findByLabelText('Rules file (JSON)');
    fireEvent.change(box, { target: { value: '{ not json' } });
    expect(await screen.findByText("The rules aren't valid JSON")).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save as draft' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(box, { target: { value: JSON.stringify(doc) } });
    expect(await screen.findByText('Valid: Monthly 2099 (monthly-2099).')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save as draft' }));
    const dialog = screen.getByRole('dialog', { name: 'Save monthly-2099 as a draft?' });
    await userEvent.type(within(dialog).getByLabelText('Reason (for the audit trail)'), 'next year');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save as draft' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.path === '/organiser/contests/draft')?.body).toEqual({ rules: JSON.stringify(doc), reason: 'next year' }),
    );
    expect(await screen.findByRole('button', { name: 'Publish…' })).toBeTruthy();
  });

  it('in judging, lists what blocks finalising and gives the command instead of a button', async () => {
    window.history.replaceState(null, '', '/organiser/contests/wae-2027');
    fakeApi(
      routes({
        'GET /organiser/contests/wae-2027': () => ({
          json: {
            id: 'wae-2027',
            title: 'Worked All Europe 2027',
            status: 'judging',
            rules: doc,
            rulesHash: 'h',
            next: null,
            due: [],
            adjustments: [],
            finalise: {
              blockers: ['2 re-scoring job(s) are still running; finish them first (npm run scoring -- step).'],
              command: 'npm run results -- finalise wae-2027 --env remote --reason "…"',
            },
          },
        }),
      }),
    );
    render(<App />);
    const box = await screen.findByRole('region', { name: /Finalising/ });
    expect(within(box).getByText(/2 re-scoring job/)).toBeTruthy();
    expect(within(box).getByText('npm run results -- finalise wae-2027 --env remote --reason "…"')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /finalise/i })).toBeNull();
    expect(screen.getByRole('region', { name: /Adjustments/ })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Fun awards' })).toBeNull();
  });

  it('shows the fun-award settings read-only, with the command to change them (026 US5)', async () => {
    window.history.replaceState(null, '', '/organiser/contests/wae-2027');
    const show = (funAwards: unknown) =>
      fakeApi(
        routes({
          'GET /organiser/contests/wae-2027': () => ({
            json: {
              id: 'wae-2027',
              title: 'Worked All Europe 2027',
              status: 'judging',
              rules: doc,
              rulesHash: 'h',
              next: null,
              due: [],
              adjustments: [],
              finalise: null,
              funAwards,
            },
          }),
        }),
      );
    show({ enabled: true, leftOut: ['marathon', 'night-owl'] });
    const { unmount } = render(<App />);
    const box = await screen.findByRole('region', { name: 'Fun awards' });
    expect(within(box).getByText('Fun awards: on (15; left out: Night Owl, The Marathon)')).toBeTruthy();
    expect(within(box).getByText('npm run admin -- results fun wae-2027')).toBeTruthy();
    expect(within(box).queryByRole('button')).toBeNull();
    unmount();
    expect(funAwardsLine({ enabled: true, leftOut: [] })).toBe('Fun awards: on (all 17)');
    expect(funAwardsLine({ enabled: false, leftOut: [] })).toBe('Fun awards: off');
  });
});
