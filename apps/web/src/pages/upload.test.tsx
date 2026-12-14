/** 005 T020: the upload page, with a fake API and the in-thread preview (no Web Worker in jsdom). */
import { compileCountryTable, parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { QSO_EXTENDED_FIELDS } from '@sdarc/radio-kit/ham';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import wae2027 from '../../../../contests/presets/wae-2027.json';
import ctyNewer from '../../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import g4oed1200 from '../../../worker/test/fixtures/logs/g4oed-1200.adi?raw';
import { App } from '../App.js';
import { apiError, CONFIG, fakeApi, PRINCIPAL, type Route } from '../test-api.js';
import { clearPreviewCache } from '../upload/run-preview.js';

const table = compileCountryTable(parseCountryFile(ctyNewer, { source: 'cty-newer.dat' }));
const signedIn = { 'GET /config': () => ({ json: CONFIG }), 'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }) };

function bootstrap(entry: Record<string, unknown> = { status: 'active', eligible: true, declarationsNeeded: [] }, rules: object = wae2027) {
  return {
    contests: [
      {
        id: 'wae-2027',
        title: 'Worked All Europe 2027',
        rules,
        rulesHash: 'h',
        versions: { country: '2027-01-15', lists: { members: 'members@1' } },
        entry,
        context: { entrantId: '1', callsign: 'G4OED', aliases: [], group: null, declarations: {}, lists: ['members'], firstUploadAt: null },
        winners: [],
        scores: {},
        uploadsCloseAt: '2027-12-05T00:00:00Z',
      },
    ],
    limits: { recordsPerBatch: 250, maxBatches: 400 },
    uploadsOpen: true,
  };
}

const status = (received: number[], over: Record<string, unknown> = {}) => ({
  id: 'a'.repeat(32),
  importToken: 't',
  mode: 'merge',
  status: received.length === 5 ? 'completed' : 'receiving',
  source: 'log.adi',
  batchCount: 5,
  batchesReceived: received,
  recordsReceived: 0,
  recordsAccepted: 900,
  recordsDuplicate: 0,
  recordsRejected: 0,
  recordsRemoved: 0,
  scopes: [],
  affectedScopes: ['wae-2027'],
  createdAt: '',
  completedAt: null,
  ...over,
});

function routes(extra: Record<string, Route> = {}, boot = bootstrap()) {
  const received: number[] = [];
  return {
    received,
    routes: {
      ...signedIn,
      'GET /scoring/bootstrap': () => ({ json: boot }),
      'GET /me/qrz': () => ({ json: { siteKeys: true, callsigns: [{ callsign: 'G4OED', kind: 'registered' }], links: [], pulls: [] } }),
      'GET /refdata/country/2027-01-15': () => ({ json: { version: '2027-01-15', source: {}, table } }),
      'GET /refdata/lists/members/1': () => ({ json: { name: 'members', version: 'members@1', entries: [{ value: 'G4OED' }] } }),
      'POST /imports': (body: unknown) => {
        const b = body as { batchIndex: number; batchCount: number; records: unknown[] };
        received.push(b.batchIndex);
        return {
          json: {
            import: status([...received].sort(), { batchCount: b.batchCount, status: received.length === b.batchCount ? 'completed' : 'receiving' }),
            batch: { index: b.batchIndex, accepted: b.records.length, duplicate: 0, rejected: 0, alreadyReceived: false },
            rejections: [],
            contests: [],
          },
        };
      },
      [`POST /imports/${'a'.repeat(32)}/finish`]: () => ({ json: { contest: { id: 'wae-2027', score: { overall: 31 }, newCredits: 31 }, pending: [] } }),
      ...extra,
    } as Record<string, Route>,
  };
}

const file = () => new File([g4oed1200], 'g4oed.adi', { type: 'text/plain' });

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/upload');
  clearPreviewCache();
  // After WAE 2027 ends, so the fixture's contacts aren't in the future.
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(Date.UTC(2027, 11, 2, 12));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Upload', () => {
  it('chooses a file by keyboard, announces progress, previews with reasons as text, uploads and shows the result', async () => {
    const r = routes();
    const api = fakeApi(r.routes);
    const user = userEvent.setup();
    render(<App />);
    const input = await screen.findByLabelText('Log file (ADIF)');
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    input.focus();
    expect(document.activeElement).toBe(input);
    await user.upload(input, file());
    expect(await screen.findByRole('heading', { name: 'What this log adds (preview)' })).toBeTruthy();
    expect(screen.getByText(/Preview ready: 1,200 contacts read/).getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText(/new credits/)).toBeTruthy();
    expect(screen.getAllByText(/already credited by an earlier contact/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/logged by a station that is not you/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /^Upload [\d,]+ contacts$/ }));
    expect(await screen.findByRole('heading', { name: 'Uploaded' })).toBeTruthy();
    expect(screen.getByText(/31 new credits, score 31/)).toBeTruthy();
    expect(r.received).toEqual([0, 1, 2, 3, 4]);
    expect(api.calls.filter((c) => c.path === '/imports').every((c) => (c.body as { batchCount: number }).batchCount === 5)).toBe(true);
    // SC-009: batch bodies carry only QsoInput fields (and custom values), never the log's other fields.
    const allowed = new Set(['call', 'station', 'operator', 'date', 'time', 'mode', 'submode', 'band', 'freq', 'grid', ...QSO_EXTENDED_FIELDS, 'custom']);
    for (const call of api.calls.filter((c) => c.path === '/imports'))
      for (const rec of (call.body as { records: Record<string, unknown>[] }).records) for (const k of Object.keys(rec)) expect(allowed.has(k), k).toBe(true);
  });

  it('023: says secret bonuses may add to the preview scores, only for a contest that has them', async () => {
    const withSecrets = { ...wae2027, secretBonuses: { multipliers: [2, 3], commitments: [{ scope: '*', fingerprint: 'ab'.repeat(32) }] } };
    fakeApi(routes({}, bootstrap(undefined, withSecrets)).routes);
    const user = userEvent.setup();
    const first = render(<App />);
    const input = await screen.findByLabelText('Log file (ADIF)');
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    await user.upload(input, file());
    expect(await screen.findByText("Secret bonuses may add to these scores. They're applied when your log is uploaded.")).toBeTruthy();
    first.unmount();

    fakeApi(routes().routes);
    render(<App />);
    const again = await screen.findByLabelText('Log file (ADIF)');
    await waitFor(() => expect((again as HTMLInputElement).disabled).toBe(false));
    await user.upload(again, file());
    await screen.findByRole('heading', { name: 'What this log adds (preview)' });
    expect(screen.queryByText(/Secret bonuses may add/)).toBeNull();
  });

  it('a second preview does not fetch the country table again', async () => {
    const api = fakeApi(routes().routes);
    const user = userEvent.setup();
    render(<App />);
    const input = await screen.findByLabelText('Log file (ADIF)');
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    await user.upload(input, file());
    await screen.findByRole('heading', { name: 'What this log adds (preview)' });
    await user.click(screen.getByRole('button', { name: 'Choose another file' }));
    await user.upload(screen.getByLabelText('Log file (ADIF)'), file());
    await screen.findByRole('heading', { name: 'What this log adds (preview)' });
    expect(api.calls.filter((c) => c.path.startsWith('/refdata/country/'))).toHaveLength(1);
  });

  it('asks for missing declarations and sends them first', async () => {
    const rules = {
      ...wae2027,
      entry: { ...wae2027.entry, declarations: [{ id: 'power', label: 'Power category', options: ['QRP', 'HIGH'], lock: 'never' }] },
    };
    const r = routes(
      { 'POST /contests/wae-2027/entry': () => ({ status: 201, json: { entry: {} } }) },
      bootstrap({ status: null, eligible: true, declarationsNeeded: ['power'] }, rules),
    );
    const api = fakeApi(r.routes);
    const user = userEvent.setup();
    render(<App />);
    const input = await screen.findByLabelText('Log file (ADIF)');
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    await user.upload(input, file());
    const group = await screen.findByRole('group', { name: 'Power category' });
    expect(group).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'QRP' }));
    await user.click(screen.getByRole('button', { name: /^Upload/ }));
    await screen.findByRole('heading', { name: 'Uploaded' });
    const entryCall = api.calls.find((c) => c.path === '/contests/wae-2027/entry');
    expect(entryCall?.body).toEqual({ declarations: { power: 'QRP' } });
    expect(api.calls.indexOf(entryCall!)).toBeLessThan(api.calls.findIndex((c) => c.path === '/imports'));
  });

  it('after a network error, "Try again" sends only the remaining batches', async () => {
    let failOnce = true;
    const r = routes();
    const base = r.routes['POST /imports']!;
    r.routes['POST /imports'] = (body, url) => {
      if ((body as { batchIndex: number }).batchIndex === 2 && failOnce) {
        failOnce = false;
        return apiError(503, 'INTERNAL_ERROR', 'Service unavailable');
      }
      return base(body, url);
    };
    r.routes['GET /me/imports'] = () => ({
      json: { imports: [{ id: 'a'.repeat(32), importToken: (api.calls.find((c) => c.path === '/imports')!.body as { importToken: string }).importToken }] },
    });
    r.routes[`GET /imports/${'a'.repeat(32)}`] = () => ({
      json: status([...r.received].sort(), {
        batchCount: 5,
        importToken: (api.calls.find((c) => c.path === '/imports')!.body as { importToken: string }).importToken,
      }),
    });
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'Date'] });
    vi.setSystemTime(Date.UTC(2027, 11, 2, 12));
    const api = fakeApi(r.routes);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<App />);
    const input = await screen.findByLabelText('Log file (ADIF)');
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    await user.upload(input, file());
    await screen.findByRole('heading', { name: 'What this log adds (preview)' });
    // A 503 is retried with backoff by the kit; make every retry fail by staying "offline" for batch 2.
    r.routes['POST /imports'] = (body, url) =>
      (body as { batchIndex: number }).batchIndex >= 2 && !r.received.includes(99)
        ? { status: 503, json: { error: { code: 'INTERNAL_ERROR', message: 'down' }, requestId: 't' } }
        : base(body, url);
    await user.click(screen.getByRole('button', { name: /^Upload/ }));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(r.received).toEqual([0, 1]);
    r.routes['POST /imports'] = base;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await screen.findByRole('heading', { name: 'Uploaded' })).toBeTruthy();
    expect(r.received).toEqual([0, 1, 2, 3, 4]);
  });
});
