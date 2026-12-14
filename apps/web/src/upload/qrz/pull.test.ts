/** 032 T025: pulling a device link through the relay (research R1; FR-006, FR-008a, FR-008c; US1-3). */
import { ApiClientError } from '@sdarc/radio-kit/web';
import { describe, expect, it, vi } from 'vitest';
import { pullDevice, pullErrorText, type PullApi, type PullInput } from './pull.js';

const NOW = Date.UTC(2027, 1, 10, 12) / 1000;

/** QRZ's ADIF for log ids `ids`, as the relay returns it. */
const adif = (ids: number[], station = true) =>
  ids
    .map(
      (id) =>
        `<APP_QRZLOG_LOGID:${String(id).length}>${id} <CALL:6>DL1XYZ <QSO_DATE:8>20270301 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW ${station ? '<STATION_CALLSIGN:5>M1ABC ' : ''}<EOR>`,
    )
    .join('\n');

/** A relay over a logbook holding `ids`; returns the API and the options it was asked. */
function relayOver(ids: number[], opts: { modified?: number[]; held?: number[] } = {}) {
  const asked: Record<string, unknown>[] = [];
  const api: PullApi = {
    request: vi.fn(async (method: string, path: string, body?: unknown) => {
      if (method === 'GET') {
        const after = Number(new URL(path, 'https://x').searchParams.get('after'));
        return { ids: (opts.held ?? []).filter((i) => i >= after), next: null };
      }
      const o = (body as { options: Record<string, number | string | boolean | object> }).options;
      asked.push(o);
      if (o.logidsOnly) return { kind: 'logids', ids };
      const pool = o.modSince ? (opts.modified ?? []) : ids;
      const page = pool.filter((i) => i >= Number(o.afterLogid ?? 0)).slice(0, Number(o.max));
      return page.length ? { kind: 'records', adif: adif(page), count: page.length } : { kind: 'empty' };
    }) as PullApi['request'],
  };
  return { api, asked };
}

const input = (api: PullApi, over: Partial<PullInput> = {}): PullInput => ({
  api,
  linkId: 7,
  key: 'ABCD-1234',
  callsign: 'M1ABC',
  firstFrom: '2027-01-01',
  maxLogid: 0,
  device: null,
  mode: 'new',
  now: NOW,
  pageSize: 3,
  ...over,
});

describe('pullDevice', () => {
  it('the first pull starts at the schemes’ start and pages by log id until a short page', async () => {
    const { api, asked } = relayOver([1, 2, 3, 4, 5]);
    const r = await pullDevice(input(api));
    expect(asked).toEqual([
      { between: { from: '2027-01-01', to: '2027-02-10' }, max: 3 },
      { between: { from: '2027-01-01', to: '2027-02-10' }, max: 3, afterLogid: 4 },
    ]);
    expect(r.records.map((x) => x.logid)).toEqual([1, 2, 3, 4, 5]);
    expect(r).toMatchObject({ highestLogid: 5, fetched: 5, requests: 2 });
  });

  it('a later pull goes on from this device’s position, then asks what changed since the day before', async () => {
    const { api, asked } = relayOver([1, 2, 3, 4, 5, 6], { modified: [2] });
    const r = await pullDevice(input(api, { device: { lastLogid: 4, lastPullAt: NOW - 3 * 86_400 } }));
    expect(asked).toEqual([
      { max: 3, afterLogid: 5 },
      { modSince: '2027-02-06', max: 3 },
    ]);
    expect(r.records.map((x) => x.logid)).toEqual([5, 6, 2]);
  });

  it('a device with no position starts above what the site holds (US1-3)', async () => {
    const { api, asked } = relayOver([1, 2, 3, 4]);
    await pullDevice(input(api, { maxLogid: 3 }));
    expect(asked[0]).toEqual({ max: 3, afterLogid: 4 });
  });

  it('the whole log comes from the schemes’ start, whatever the position', async () => {
    const { api, asked } = relayOver([1, 2]);
    const r = await pullDevice(input(api, { mode: 'whole', device: { lastLogid: 2, lastPullAt: NOW } }));
    expect(asked).toEqual([{ between: { from: '2027-01-01', to: '2027-02-10' }, max: 3 }]);
    expect(r.records).toHaveLength(2);
  });

  it('a check finds the ids the site holds that QRZ no longer has', async () => {
    const { api } = relayOver([1, 3], { held: [1, 2, 3, 4] });
    const r = await pullDevice(input(api, { mode: 'check' }));
    expect(r.removed).toEqual([2, 4]);
    expect(r.records).toEqual([]);
  });

  it('gives a record with no station the link’s callsign', async () => {
    const api: PullApi = { request: vi.fn(async () => ({ kind: 'records', adif: adif([9], false), count: 1 })) as PullApi['request'] };
    const r = await pullDevice(input(api, { callsign: 'G9XYZ', pageSize: 5 }));
    expect(r.records[0]?.qso).toMatchObject({ call: 'DL1XYZ', station: 'G9XYZ' });
  });

  it('stops when asked', async () => {
    const stop = new AbortController();
    const { api } = relayOver([1, 2, 3, 4, 5, 6, 7]);
    const onProgress = vi.fn(() => stop.abort());
    await expect(pullDevice(input(api, { signal: stop.signal, onProgress }))).rejects.toMatchObject({ name: 'AbortError' });
    expect(api.request).toHaveBeenCalledTimes(1);
  });

  it('says what went wrong in plain words', () => {
    expect(pullErrorText(new ApiClientError('QRZ_REFUSED', 'x', 422))).toMatch(/didn’t accept the key/);
    expect(pullErrorText(new ApiClientError('QRZ_UNAVAILABLE', 'x', 502))).toMatch(/isn’t answering/);
    expect(pullErrorText(new DOMException('Stopped', 'AbortError'))).toBe('Stopped. Nothing was sent.');
  });
});
