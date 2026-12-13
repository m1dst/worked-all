/** 005 T043 (US4): filling in custom values on the preview, and the single-contact form. */
import { compileCountryTable, parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import wac2015 from '../../../../contests/presets/wac-2015.json';
import counties from '../../../../contests/lists/uk-counties-2015.json';
import ctyNewer from '../../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { App } from '../App.js';
import { CONFIG, fakeApi, PRINCIPAL, apiError, type Route } from '../test-api.js';
import { clearPreviewCache } from '../upload/run-preview.js';

const table = compileCountryTable(parseCountryFile(ctyNewer, { source: 'cty-newer.dat' }));
const shift = (iso: string) => iso.replace('2015-', '2027-');
const rules = {
  ...wac2015,
  id: 'wac-test',
  period: {
    ...wac2015.period,
    start: shift(wac2015.period.start),
    end: shift(wac2015.period.end),
    uploadsCloseAt: '2027-12-05T00:00:00Z',
    segments: wac2015.period.segments.map((s) => ({ ...s, start: shift(s.start), end: shift(s.end), uploadsCloseAt: '2027-12-05T00:00:00Z' })),
  },
};
const boot = {
  contests: [
    {
      id: 'wac-test',
      title: 'Worked All Counties 2027',
      rules,
      rulesHash: 'h',
      versions: { country: '2027-01-15', lists: { members: 'members@1', 'uk-counties-2015': 'uk-counties-2015@1' } },
      entry: { status: 'active', eligible: true, declarationsNeeded: [] },
      context: { entrantId: '1', callsign: 'G4OED', aliases: [], group: null, declarations: { power: '100W' }, lists: ['members'], firstUploadAt: null },
      winners: [],
      scores: {},
      uploadsCloseAt: '2027-12-05T00:00:00Z',
    },
  ],
  limits: { recordsPerBatch: 250, maxBatches: 400 },
  uploadsOpen: true,
};
const routes = (extra: Record<string, Route> = {}): Record<string, Route> => ({
  'GET /config': () => ({ json: CONFIG }),
  'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
  'GET /scoring/bootstrap': () => ({ json: boot }),
  'GET /refdata/country/2027-01-15': () => ({ json: { version: '2027-01-15', source: {}, table } }),
  'GET /refdata/lists/members/1': () => ({ json: { name: 'members', version: 'members@1', entries: [{ value: 'G4OED' }] } }),
  'GET /refdata/lists/uk-counties-2015/1': () => ({ json: { name: 'uk-counties-2015', version: 'uk-counties-2015@1', entries: counties.entries } }),
  ...extra,
});
const field = (k: string, v: string) => `<${k}:${v.length}>${v}`;
const adif = ['G3AAA', 'G3BBB', 'G3CCC']
  .map(
    (c, i) =>
      [field('CALL', c), field('QSO_DATE', `2027060${i + 1}`), field('TIME_ON', '120000'), field('BAND', '40m'), field('MODE', 'SSB')].join('') + '<EOR>',
  )
  .join('\n');

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  clearPreviewCache();
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(Date.UTC(2027, 11, 2, 12));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('custom values on the preview', () => {
  it('028: shows a Country column, with the flag, when the contest counts countries', async () => {
    window.history.replaceState(null, '', '/upload');
    const countries = { ...rules, entity: { of: 'country', label: 'country', labelPlural: 'countries' } };
    fakeApi(routes({ 'GET /scoring/bootstrap': () => ({ json: { ...boot, contests: [{ ...boot.contests[0]!, rules: countries }] } }) }));
    const user = userEvent.setup();
    render(<App />);
    const input = await screen.findByLabelText('Log file (ADIF)');
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    await user.upload(input, new File([adif], 'log.adi'));
    expect(await screen.findByText('3 contacts need a county')).toBeTruthy();
    const table = screen.getByRole('combobox', { name: /County for G3AAA/ }).closest('table')!;
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent)[1],
    ).toBe('Country');
    const cell = within(within(table).getAllByRole('row')[1]!).getAllByRole('cell')[1]!;
    expect(cell.textContent).toBe('England');
    expect(cell.querySelector('img.flag')!.getAttribute('src')).toBe('/flags/gb-eng.png');
  });

  it('lists contacts needing a county, limits the combobox to the list, and updates the counts', async () => {
    window.history.replaceState(null, '', '/upload');
    fakeApi(routes());
    const user = userEvent.setup();
    render(<App />);
    const input = await screen.findByLabelText('Log file (ADIF)');
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    await user.upload(input, new File([adif], 'log.adi'));
    expect(await screen.findByText('3 contacts need a county')).toBeTruthy();
    const first = screen.getByRole('combobox', { name: /County for G3AAA/ });
    expect(first.getAttribute('list')).toBeTruthy();
    expect(document.querySelectorAll(`#${first.getAttribute('list')} option`)).toHaveLength(counties.entries.length);
    await user.type(first, 'Narnia');
    fireEvent.blur(first);
    expect(await screen.findByText('Choose a county from the list.')).toBeTruthy();
    await user.clear(first);
    await user.type(first, 'arran');
    fireEvent.blur(first);
    await user.click(screen.getByRole('button', { name: 'Use these values' }));
    expect(await screen.findByText('2 contacts need a county')).toBeTruthy();
    expect(screen.getByText('1 new credit')).toBeTruthy();
  });
});

describe('/contacts/new', () => {
  it('validates next to the fields and shows the result', async () => {
    window.history.replaceState(null, '', '/contacts/new');
    const api = fakeApi(
      routes({
        'POST /contacts': (body) =>
          (body as { record: { band: string } }).record.band === '2m'
            ? apiError(400, 'VALIDATION_FAILED', "This date is outside every contest that's open to you.", { field: 'date' })
            : { status: 201, json: { batch: { accepted: 1, duplicate: 0 }, finished: [{ id: 'wac-test', score: { '100w-year': 1 }, newCredits: 1 }] } },
      }),
    );
    const user = userEvent.setup();
    render(<App />);
    const submit = await screen.findByRole('button', { name: 'Add contact' });
    await waitFor(() => expect((submit as HTMLButtonElement).disabled).toBe(false));
    await user.click(submit);
    expect(screen.getByText('Enter the callsign you worked.')).toBeTruthy();
    expect(screen.getByText('Choose a band.')).toBeTruthy();
    expect(screen.getByLabelText('Callsign worked').getAttribute('aria-describedby')).toBe('nc-call-error');
    expect(api.calls.some((c) => c.path === '/contacts')).toBe(false);

    await user.type(screen.getByLabelText('Callsign worked'), 'g3ddd');
    fireEvent.change(screen.getByLabelText('Date (UTC)'), { target: { value: '2027-06-04' } });
    fireEvent.change(screen.getByLabelText('Time (UTC)'), { target: { value: '12:00' } });
    await user.selectOptions(screen.getByLabelText('Band'), '2m');
    await user.type(screen.getByLabelText('County (Worked All Counties 2027)'), 'central');
    await user.click(submit);
    expect(await screen.findByText("This date is outside every contest that's open to you.")).toBeTruthy();

    await user.selectOptions(screen.getByLabelText('Band'), '40m');
    await user.click(submit);
    expect(await screen.findByText('Worked All Counties 2027: 1 new credit, score 1.')).toBeTruthy();
    const sent = api.calls.filter((c) => c.path === '/contacts').at(-1)!.body;
    expect(sent).toEqual({
      record: { call: 'G3DDD', date: '20270604', time: '120000', band: '40m', mode: 'SSB' },
      custom: { 'wac-test': { county: 'CENTRAL' } },
    });
  });
});
