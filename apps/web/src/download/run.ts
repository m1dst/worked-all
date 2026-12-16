/**
 * 035: a member's whole log as one ADIF file, written here in the browser (research R3, R10).
 * Loaded only when the member clicks, so radio-kit's writer stays out of the main bundle.
 *
 * Starts a download, fetches its pages one after another, turns each page into ADIF text as it
 * arrives, and saves one file only once the last page is in (FR-011): a failure or a stop saves
 * nothing.
 */
import { adifHeader, qsoToAdif, type AdifQso } from '@sdarc/radio-kit/adif';
import { ApiClientError } from '@sdarc/radio-kit/web';

export interface DownloadApi {
  get<T>(path: string, signal?: AbortSignal): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
}

interface Start {
  id: string | null;
  callsign: string;
  first: string | null;
  last: string | null;
}
interface Page {
  columns: string[];
  rows: unknown[][];
  next: string | null;
}

export interface Progress {
  contacts: number;
  /** The latest contact time so far, and the log's span (Unix seconds), for progress by date (R5). */
  reached: number;
  first: number;
  last: number;
}

export type DownloadResult =
  | { kind: 'saved'; contacts: number; fileName: string }
  | { kind: 'empty' }
  | { kind: 'stopped' }
  | { kind: 'failed'; why: 'lost' | 'off' }
  | { kind: 'failed'; why: 'limit' | 'quota'; retryAt: string };

export interface RunOptions {
  api: DownloadApi;
  /** Saves the finished file (the default clicks a temporary download link). */
  save?: (blob: Blob, fileName: string) => void;
  onProgress?: (p: Progress) => void;
  signal?: AbortSignal;
  /** Unix seconds; the file's date and CREATED_TIMESTAMP. */
  now?: number;
  programVersion?: string;
}

/**
 * `APP_WORKEDALL_<CONTEST>_<FIELD>` (R9), upper-cased, with anything but letters, digits and `_`
 * turned into `_` (ADIF readers, radio-kit's included, take only those): `scrabble-2026` →
 * `SCRABBLE_2026`.
 */
export function appFieldName(contest: string, field: string): string {
  return `APP_WORKEDALL_${contest}_${field}`.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
}

const text = (v: unknown) => (v === null || v === undefined ? null : String(v));

/** Maps one page row to the kit's contact (data-model.md, "Contact → ADIF"). */
function toQso(columns: string[], r: unknown[]): AdifQso {
  const v = (k: string) => r[columns.indexOf(k)];
  const extra: Record<string, string> = {};
  try {
    const custom = JSON.parse(String(v('custom_json') ?? '{}')) as Record<string, Record<string, unknown>>;
    for (const [contest, values] of Object.entries(custom))
      for (const [field, value] of Object.entries(values ?? {})) {
        const name = appFieldName(contest, field);
        if (value !== null && value !== undefined) extra[name] = String(value);
      }
  } catch {
    // Unreadable custom values are left out; the contact itself is still written.
  }
  return {
    call: String(v('worked_call')),
    qsoAt: Number(v('qso_at')),
    mode: String(v('mode')),
    station: text(v('station_call')),
    operator: text(v('operator')),
    band: text(v('band')),
    bandRx: text(v('band_rx')),
    submode: text(v('submode')),
    grid: text(v('grid')),
    myGrid: text(v('my_grid')),
    propMode: text(v('prop_mode')),
    satName: text(v('sat_name')),
    potaRef: text(v('pota_ref')),
    sotaRef: text(v('sota_ref')),
    wwffRef: text(v('wwff_ref')),
    myPotaRef: text(v('my_pota_ref')),
    mySotaRef: text(v('my_sota_ref')),
    myWwffRef: text(v('my_wwff_ref')),
    iota: text(v('iota')),
    sig: text(v('sig')),
    sigInfo: text(v('sig_info')),
    state: text(v('state')),
    cnty: text(v('cnty')),
    txPwr: text(v('tx_pwr')),
    ...(Object.keys(extra).length ? { extra } : {}),
  };
}

function saveWithLink(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const seconds = (iso: string) => Date.parse(iso) / 1000;
const isoOf = (s: number) => new Date(s * 1000).toISOString().replace('.000Z', 'Z');

function failure(e: unknown, now: number): DownloadResult {
  if (e instanceof ApiClientError) {
    if (e.code === 'DOWNLOADS_OFF') return { kind: 'failed', why: 'off' };
    if (e.code === 'RATE_LIMITED') {
      const after = Number(e.details?.retryAfterSeconds ?? e.retryAfter ?? 3600);
      return { kind: 'failed', why: 'limit', retryAt: isoOf(now + after) };
    }
    if (e.code === 'QUOTA_EXCEEDED')
      return { kind: 'failed', why: 'quota', retryAt: String(e.details?.resumesAt ?? isoOf(Math.floor(now / 86_400 + 1) * 86_400)) };
  }
  return { kind: 'failed', why: 'lost' };
}

export async function runDownload(opts: RunOptions): Promise<DownloadResult> {
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const stopped = () => opts.signal?.aborted === true;
  let start: Start;
  try {
    start = await opts.api.post<Start>('/me/contacts/download');
  } catch (e) {
    return failure(e, now);
  }
  if (start.id === null || start.first === null || start.last === null) return { kind: 'empty' };
  const first = seconds(start.first);
  const last = seconds(start.last);
  const parts = [
    adifHeader({ programId: 'WorkedAll', programVersion: opts.programVersion, createdAt: now, text: `${start.callsign}'s contacts as Worked All holds them` }),
  ];
  let contacts = 0;
  let next: string | null = null;
  do {
    if (stopped()) return { kind: 'stopped' };
    let page: Page;
    try {
      page = await opts.api.get<Page>(`/me/contacts/download/${encodeURIComponent(start.id)}${next ? `?after=${next}` : ''}`, opts.signal);
    } catch (e) {
      return stopped() ? { kind: 'stopped' } : failure(e, now);
    }
    if (stopped()) return { kind: 'stopped' };
    let reached = first;
    for (const r of page.rows) {
      const q = toQso(page.columns, r);
      parts.push(qsoToAdif(q));
      reached = q.qsoAt;
    }
    contacts += page.rows.length;
    opts.onProgress?.({ contacts, reached, first, last });
    next = page.next;
  } while (next);
  const fileName = `${start.callsign}-worked-all-${isoOf(now).slice(0, 10)}.adi`;
  (opts.save ?? saveWithLink)(new Blob(parts, { type: 'text/plain' }), fileName);
  return { kind: 'saved', contacts, fileName };
}
