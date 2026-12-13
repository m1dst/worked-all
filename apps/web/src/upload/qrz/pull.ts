/**
 * 032: pulling a device link through the site's relay (research R1; FR-006, FR-008a, FR-008c; US1).
 * The key stays in this browser except for each relayed read. Pages are asked by log id
 * (`AFTERLOGID` is inclusive, so the next page starts one above the highest id seen) and a page
 * shorter than asked ends the sequence.
 *
 * - `new`: from this device's position; with none, from the site's highest held id (US1-3); with
 *   neither, the first pull, from the schemes' start (`BETWEEN`). A later pull also asks for records
 *   changed since the day before the last pull (`MODSINCE`), as a second sequence (R1, until
 *   T002 shows one sequence does both).
 * - `whole`: every record from the schemes' start, for a replace upload.
 * - `check`: QRZ's log ids against the ones the site holds, to find deletions.
 */
import { recordToQsoInput } from '@sdarc/radio-kit/adif';
import type { QsoInput } from '@sdarc/radio-kit/ham';
import { qrzRecords, type FetchOptions } from '@sdarc/radio-kit/qrz';
import { ApiClientError } from '@sdarc/radio-kit/web';

export const DEVICE_PAGE = 250;

export interface PullApi {
  request<T>(method: 'GET' | 'POST', path: string, body?: unknown, o?: { signal?: AbortSignal }): Promise<T>;
}

type Relayed = { kind: 'records'; adif: string; count: number } | { kind: 'logids'; ids: number[] } | { kind: 'empty' };

export interface PulledRecord {
  logid: number;
  qso: QsoInput;
}

export interface PullInput {
  api: PullApi;
  linkId: number;
  key: string;
  /** The link's callsign: records with neither STATION_CALLSIGN nor OPERATOR were logged as it. */
  callsign: string;
  /** `YYYY-MM-DD`, the earliest start of the schemes open for uploads (FR-008a). */
  firstFrom: string;
  /** The highest log id the site holds for the link. */
  maxLogid: number;
  /** This device's position, if it has pulled before. */
  device: { lastLogid: number; lastPullAt: number | null } | null;
  mode: 'new' | 'whole' | 'check';
  /** Unix seconds. */
  now: number;
  signal?: AbortSignal;
  onProgress?: (p: { requests: number; records: number }) => void;
  pageSize?: number;
}

export interface PullResult {
  records: PulledRecord[];
  /** The highest log id seen (records sent or not): the new position. */
  highestLogid: number;
  fetched: number;
  /** `check` only: log ids the site holds that QRZ no longer has. */
  removed: number[];
  requests: number;
}

const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

function aborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
}

export async function pullDevice(input: PullInput): Promise<PullResult> {
  const size = input.pageSize ?? DEVICE_PAGE;
  const out: PullResult = { records: [], highestLogid: 0, fetched: 0, removed: [], requests: 0 };
  const seen = new Set<number>();
  const relay = async (options: FetchOptions): Promise<Relayed> => {
    aborted(input.signal);
    out.requests++;
    const r = await input.api.request<Relayed>(
      'POST',
      '/me/qrz/fetch',
      { linkId: input.linkId, key: input.key, options },
      input.signal ? { signal: input.signal } : {},
    );
    input.onProgress?.({ requests: out.requests, records: out.fetched });
    return r;
  };

  /** Pages from `from` upwards with the other options fixed, until a short page. */
  const sequence = async (fixed: FetchOptions, from: number) => {
    let after = from;
    for (;;) {
      const r = await relay({ ...fixed, max: size, ...(after > 0 ? { afterLogid: after } : {}) });
      if (r.kind !== 'records') return;
      const page = qrzRecords(r.adif);
      let top = 0;
      for (const { logid, record } of page) {
        top = Math.max(top, logid);
        out.fetched++;
        if (seen.has(logid)) continue;
        seen.add(logid);
        const qso = recordToQsoInput(record, { extended: true });
        if (!qso.station && !qso.operator) qso.station = input.callsign;
        out.records.push({ logid, qso });
      }
      out.highestLogid = Math.max(out.highestLogid, top);
      input.onProgress?.({ requests: out.requests, records: out.fetched });
      if (page.length < size || top < after) return;
      after = top + 1;
    }
  };

  const between = { from: input.firstFrom, to: day(input.now) };
  if (input.mode === 'check') {
    const r = await relay({ logidsOnly: true, between });
    const theirs = new Set(r.kind === 'logids' ? r.ids : []);
    let after: number | null = 0;
    while (after !== null) {
      aborted(input.signal);
      const held: { ids: number[]; next: number | null } = await input.api.request(
        'GET',
        `/me/qrz/links/${input.linkId}/logids?after=${after}`,
        undefined,
        input.signal ? { signal: input.signal } : {},
      );
      for (const id of held.ids) if (!theirs.has(id)) out.removed.push(id);
      after = held.next;
    }
    return out;
  }
  if (input.mode === 'whole') {
    await sequence({ between }, 0);
    return out;
  }
  const position = input.device && input.device.lastLogid > 0 ? input.device.lastLogid : input.maxLogid;
  if (position > 0) {
    await sequence({}, position + 1);
    const since = input.device?.lastPullAt;
    if (since) await sequence({ modSince: day(since - 86_400) }, 0);
  } else await sequence({ between }, 0);
  return out;
}

/** What a member reads when a pull goes wrong (contracts/ui.md). */
export function pullErrorText(e: unknown): string {
  if (e instanceof DOMException && e.name === 'AbortError') return 'Stopped. Nothing was sent.';
  if (e instanceof ApiClientError)
    switch (e.code) {
      case 'QRZ_REFUSED':
        return 'QRZ didn’t accept the key. Check it on QRZ’s logbook settings page, and that your subscription allows API access.';
      case 'QRZ_UNAVAILABLE':
        return 'QRZ isn’t answering at the moment. Try again later.';
      case 'QRZ_UNREADABLE':
        return 'QRZ’s reply couldn’t be read. Try again later.';
      case 'RATE_LIMITED':
        return 'That’s a lot of pulls for one hour. Try again later.';
      case 'NOT_FOUND':
        return 'This logbook isn’t linked any more.';
      default:
        return e.message;
    }
  if (e instanceof Error && e.name === 'QrzUnreadable') return 'QRZ’s reply couldn’t be read. Try again later.';
  return e instanceof Error ? e.message : 'Something went wrong.';
}
