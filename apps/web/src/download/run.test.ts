/** 035 T016: the download runner — pages in, one ADIF file out, nothing saved unless every page arrived. */
import { parseAdif } from '@sdarc/radio-kit/adif';
import { ApiClientError } from '@sdarc/radio-kit/web';
import { describe, expect, it, vi } from 'vitest';
import { appFieldName, runDownload, type DownloadApi } from './run.js';

const COLUMNS = [
  'worked_call',
  'station_call',
  'operator',
  'qso_at',
  'band',
  'band_rx',
  'mode',
  'submode',
  'grid',
  'my_grid',
  'prop_mode',
  'sat_name',
  'pota_ref',
  'sota_ref',
  'wwff_ref',
  'my_pota_ref',
  'my_sota_ref',
  'my_wwff_ref',
  'iota',
  'sig',
  'sig_info',
  'state',
  'cnty',
  'tx_pwr',
  'custom_json',
];
const T = Date.UTC(2024, 2, 1, 18, 4, 11) / 1000;
const row = (call: string, at: number, extra: Partial<Record<string, unknown>> = {}) =>
  COLUMNS.map((k) =>
    k in extra
      ? extra[k]
      : (({ worked_call: call, station_call: 'M1DST', qso_at: at, band: '20m', mode: 'CW', custom_json: '{}' } as Record<string, unknown>)[k] ?? null),
  );

const START = {
  id: 'abc',
  callsign: 'M1DST',
  asOf: '2026-12-15T10:42:00Z',
  expiresAt: '2026-12-15T11:12:00Z',
  first: '2024-03-01T18:04:11Z',
  last: '2024-03-03T00:00:00Z',
};

function api(pages: (unknown | Error)[], start: unknown = START): DownloadApi & { get: ReturnType<typeof vi.fn> } {
  let i = 0;
  return {
    post: vi.fn(async () => start),
    get: vi.fn(async () => {
      const p = pages[i++];
      if (p instanceof Error) throw p;
      return p;
    }),
  } as DownloadApi & { get: ReturnType<typeof vi.fn> };
}

const NOW = Date.UTC(2026, 11, 15, 10, 42) / 1000;

describe('runDownload', () => {
  it('turns the pages into one ADIF file and saves it under the callsign and date', async () => {
    const a = api([
      {
        columns: COLUMNS,
        rows: [row('DL1AA', T, { pota_ref: 'DE-0001', sat_name: 'QO-100', custom_json: '{"scrabble-2026":{"bonus":"yes","n":3}}' })],
        next: 'c1',
      },
      { columns: COLUMNS, rows: [row('ÄB1C', T + 60), row('F5BBB', T + 120)], next: null },
    ]);
    const save = vi.fn();
    const progress = vi.fn();
    const r = await runDownload({ api: a, save, now: NOW, onProgress: progress, programVersion: '1.2.3' });
    expect(r).toEqual({ kind: 'saved', contacts: 3, fileName: 'M1DST-worked-all-2026-12-15.adi' });
    expect(a.get.mock.calls.map((c) => c[0])).toEqual(['/me/contacts/download/abc', '/me/contacts/download/abc?after=c1']);
    expect(save).toHaveBeenCalledTimes(1);
    const [blob, name] = save.mock.calls[0]!;
    expect(name).toBe('M1DST-worked-all-2026-12-15.adi');
    const parsed = parseAdif(await (blob as Blob).text());
    expect(parsed.errors).toEqual([]);
    expect(parsed.header).toMatchObject({ PROGRAMID: 'WorkedAll', PROGRAMVERSION: '1.2.3', ADIF_VER: '3.1.4' });
    expect(parsed.records.map((x) => x.CALL)).toEqual(['DL1AA', 'ÄB1C', 'F5BBB']);
    expect(parsed.records[0]).toMatchObject({
      QSO_DATE: '20240301',
      TIME_ON: '180411',
      STATION_CALLSIGN: 'M1DST',
      POTA_REF: 'DE-0001',
      SAT_NAME: 'QO-100',
      APP_WORKEDALL_SCRABBLE_2026_BONUS: 'yes',
      APP_WORKEDALL_SCRABBLE_2026_N: '3',
    });
    expect(progress).toHaveBeenLastCalledWith({ contacts: 3, reached: T + 120, first: T, last: Date.UTC(2024, 2, 3) / 1000 });
  });

  it('with no contacts: nothing fetched, nothing saved', async () => {
    const a = api([], { ...START, id: null, first: null, last: null });
    const save = vi.fn();
    expect(await runDownload({ api: a, save, now: NOW })).toEqual({ kind: 'empty' });
    expect(a.get).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ['lost', new ApiClientError('NETWORK_ERROR', 'x', 0), { kind: 'failed', why: 'lost' }],
    ['off', new ApiClientError('DOWNLOADS_OFF', 'x', 403), { kind: 'failed', why: 'off' }],
    [
      'quota',
      new ApiClientError('QUOTA_EXCEEDED', 'x', 503, { resumesAt: '2026-12-16T00:00:00Z' }),
      { kind: 'failed', why: 'quota', retryAt: '2026-12-16T00:00:00Z' },
    ],
    ['expired', new ApiClientError('NOT_FOUND', 'x', 404), { kind: 'failed', why: 'lost' }],
  ])('a page failing mid-way (%s) saves nothing', async (_n, err, want) => {
    const a = api([{ columns: COLUMNS, rows: [row('DL1AA', T)], next: 'c1' }, err]);
    const save = vi.fn();
    expect(await runDownload({ api: a, save, now: NOW })).toEqual(want);
    expect(save).not.toHaveBeenCalled();
  });

  it('a refused start: the hourly limit, with when to try again', async () => {
    const a = api([]);
    a.post = vi.fn(async () => {
      throw new ApiClientError('RATE_LIMITED', 'x', 429, { retryAfterSeconds: 600 }, 600);
    });
    expect(await runDownload({ api: a, save: vi.fn(), now: NOW })).toEqual({ kind: 'failed', why: 'limit', retryAt: '2026-12-15T10:52:00Z' });
  });

  it('stopping saves nothing', async () => {
    const ctl = new AbortController();
    const a = api([{ columns: COLUMNS, rows: [row('DL1AA', T)], next: 'c1' }]);
    a.get.mockImplementationOnce(async () => {
      ctl.abort();
      return { columns: COLUMNS, rows: [row('DL1AA', T)], next: 'c1' };
    });
    const save = vi.fn();
    expect(await runDownload({ api: a, save, now: NOW, signal: ctl.signal })).toEqual({ kind: 'stopped' });
    expect(save).not.toHaveBeenCalled();
  });
});

describe('appFieldName', () => {
  it('names a contest custom value, upper-cased, with only letters, digits and _', () => {
    expect(appFieldName('scrabble-2026', 'bonus')).toBe('APP_WORKEDALL_SCRABBLE_2026_BONUS');
    expect(appFieldName('a b', 'x:y')).toBe('APP_WORKEDALL_A_B_X_Y');
  });
});
