/**
 * 035: a member's whole log for an ADIF download (specs/035-adif-log-download, ADR-0037).
 *
 * The Worker never writes ADIF: a 100,000-contact log would take ~250 ms of CPU (research R3). It
 * starts a download (a `contact_downloads` row freezing the set at `as_of`) and serves the contacts
 * in keyset pages of DOWNLOAD_PAGE_ROWS over `contacts_player_time` (research R4); the browser
 * writes the file with radio-kit's `qsoToAdif`. Each page adds its rows read to
 * `usage_daily.download_rows` (research R7), and an organiser can switch the feature off (R8).
 */
import { isoUtc } from '@sdarc/radio-kit/ham';
import { DOWNLOAD_PAGE_ROWS, DOWNLOAD_ROWS_PER_DAY } from '../scoring/limits.js';
import { dayOf, nextMidnight } from '../scoring/usage.js';
import { setRawSettingStmt } from '../settings.js';

export const CONTACT_DOWNLOADS_KEY = 'downloads.contacts';
/** A started download's pages are served for 30 minutes. */
export const DOWNLOAD_LIFETIME = 1800;

/** The columns of a page, in order (contracts/http.md). */
export const DOWNLOAD_COLUMNS = [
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
] as const;

export interface Download {
  id: string;
  playerId: number;
  asOf: number;
  expiresAt: number;
}

export interface Cursor {
  qsoAt: number;
  fingerprint: string;
}

// ── the switch (research R8) ───────────────────────────────────────────────────────────────

/** On unless an organiser stored `false` (FR-015: missing or unreadable means on). */
export function contactDownloadsOf(valueJson: string | null | undefined): boolean {
  if (!valueJson) return true;
  try {
    return JSON.parse(valueJson) !== false;
  } catch {
    return true;
  }
}

export const contactDownloadsStmt = (db: D1Database) => db.prepare('SELECT value_json, updated_at FROM settings WHERE key = ?1').bind(CONTACT_DOWNLOADS_KEY);

export async function contactDownloadsState(db: D1Database): Promise<{ on: boolean; changedAt: number | null }> {
  const row = await contactDownloadsStmt(db).first<{ value_json: string; updated_at: number }>();
  return { on: contactDownloadsOf(row?.value_json), changedAt: row?.updated_at ?? null };
}

/** The setting and its audit row (`settings.contact_downloads`), for one batch. */
export function setContactDownloadsStmts(db: D1Database, on: boolean, input: { actor: string; reason: string; now: number }): D1PreparedStatement[] {
  return [
    setRawSettingStmt(db, CONTACT_DOWNLOADS_KEY, on, input.now),
    db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(input.now, input.actor, 'settings.contact_downloads', on ? 'on' : 'off', input.reason),
  ];
}

// ── the daily guard (research R7) ──────────────────────────────────────────────────────────

export const downloadRowsTodayStmt = (db: D1Database, now: number) => db.prepare('SELECT download_rows FROM usage_daily WHERE day = ?1').bind(dayOf(now));

/** Null while there is room today, else when downloads resume. */
export function quotaResumesAt(downloadRows: number | undefined, now: number): number | null {
  return (downloadRows ?? 0) >= DOWNLOAD_ROWS_PER_DAY ? nextMidnight(now) : null;
}

/** Adds a page's rows read to today's ledger. */
export function recordDownloadRowsStmt(db: D1Database, rows: number, now: number): D1PreparedStatement {
  return db
    .prepare(
      'INSERT INTO usage_daily (day, download_rows) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET download_rows = download_rows + excluded.download_rows',
    )
    .bind(dayOf(now), rows);
}

// ── starting ───────────────────────────────────────────────────────────────────────────────

/** The member's first and last contact times: two index lookups (research R5). */
export async function spanOf(db: D1Database, playerId: number): Promise<{ first: number; last: number } | null> {
  const r = await db
    .prepare('SELECT (SELECT MIN(qso_at) FROM contacts WHERE player_id = ?1) AS first, (SELECT MAX(qso_at) FROM contacts WHERE player_id = ?1) AS last')
    .bind(playerId)
    .first<{ first: number | null; last: number | null }>();
  return r?.first == null || r.last == null ? null : { first: r.first, last: r.last };
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

const randomId = () => b64url(crypto.getRandomValues(new Uint8Array(16)));

/** The row and the audit entry (`entrant.contacts_download`), for one batch. */
export function startDownloadStmts(
  db: D1Database,
  input: { playerId: number; callsign: string; now: number },
): { download: Download; stmts: D1PreparedStatement[] } {
  const download: Download = { id: randomId(), playerId: input.playerId, asOf: input.now, expiresAt: input.now + DOWNLOAD_LIFETIME };
  return {
    download,
    stmts: [
      db
        .prepare('INSERT INTO contact_downloads (id, player_id, as_of, started_at, expires_at) VALUES (?1, ?2, ?3, ?3, ?4)')
        .bind(download.id, download.playerId, download.asOf, download.expiresAt),
      db
        .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, NULL, ?5)')
        .bind(input.now, `entrant:${input.playerId}`, 'entrant.contacts_download', input.callsign, JSON.stringify({ id: download.id, asOf: download.asOf })),
    ],
  };
}

// ── pages ──────────────────────────────────────────────────────────────────────────────────

/** A live download of this member, or no row (unknown, another member's, or expired). */
export const liveDownloadStmt = (db: D1Database, id: string, playerId: number, now: number) =>
  db.prepare('SELECT id, player_id, as_of, expires_at FROM contact_downloads WHERE id = ?1 AND player_id = ?2 AND expires_at >= ?3').bind(id, playerId, now);

export function downloadOf(row: { id: string; player_id: number; as_of: number; expires_at: number } | undefined | null): Download | null {
  return row ? { id: row.id, playerId: row.player_id, asOf: row.as_of, expiresAt: row.expires_at } : null;
}

export function encodeCursor(c: Cursor): string {
  return b64url(new TextEncoder().encode(`${c.qsoAt}|${c.fingerprint}`));
}

/** The cursor, or null when it isn't one of ours. */
export function decodeCursor(s: string): Cursor | null {
  if (!/^[A-Za-z0-9_-]{1,400}$/.test(s)) return null;
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(
      Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (ch) => ch.charCodeAt(0)),
    );
    const bar = text.indexOf('|');
    const qsoAt = Number(text.slice(0, bar));
    const fingerprint = text.slice(bar + 1);
    return bar > 0 && Number.isInteger(qsoAt) && fingerprint.length > 0 ? { qsoAt, fingerprint } : null;
  } catch {
    return null;
  }
}

/**
 * One page: DOWNLOAD_PAGE_ROWS + 1 rows in `(qso_at, fingerprint)` order after the cursor, frozen at
 * `as_of`. The extra row only says there is another page. `fingerprint` is the last column.
 */
export function pageStmt(db: D1Database, d: Download, after: Cursor | null): D1PreparedStatement {
  return db
    .prepare(
      `SELECT ${DOWNLOAD_COLUMNS.join(', ')}, fingerprint FROM contacts
        WHERE player_id = ?1 AND created_at <= ?2 AND (qso_at, fingerprint) > (?3, ?4)
        ORDER BY qso_at, fingerprint LIMIT ?5`,
    )
    .bind(d.playerId, d.asOf, after?.qsoAt ?? -1, after?.fingerprint ?? '', DOWNLOAD_PAGE_ROWS + 1);
}

export interface Page {
  rows: unknown[][];
  next: string | null;
}

/** Splits a raw page into the rows sent and the next cursor. */
export function pageOf(raw: unknown[][]): Page {
  const more = raw.length > DOWNLOAD_PAGE_ROWS;
  const sent = more ? raw.slice(0, DOWNLOAD_PAGE_ROWS) : raw;
  const last = sent[sent.length - 1];
  const fp = DOWNLOAD_COLUMNS.length;
  return {
    rows: sent.map((r) => r.slice(0, fp)),
    next: more && last ? encodeCursor({ qsoAt: last[DOWNLOAD_COLUMNS.indexOf('qso_at')] as number, fingerprint: last[fp] as string }) : null,
  };
}

/** Counts a served page on the download row; the last page finishes it. */
export function markPageStmt(db: D1Database, d: Download, rows: number, last: boolean, now: number): D1PreparedStatement {
  return db
    .prepare(
      'UPDATE contact_downloads SET pages = pages + 1, rows_sent = rows_sent + ?2, finished_at = CASE WHEN ?3 THEN ?4 ELSE finished_at END WHERE id = ?1',
    )
    .bind(d.id, rows, last ? 1 : 0, now);
}

/** For the organiser overview: today's downloads and rows read. */
export async function downloadsToday(db: D1Database, now: number): Promise<{ downloads: number; rowsRead: number; stopAt: number }> {
  const dayStart = Math.floor(now / 86_400) * 86_400;
  const [n, rows] = await db.batch([
    db.prepare('SELECT COUNT(*) AS n FROM contact_downloads WHERE started_at >= ?1').bind(dayStart),
    downloadRowsTodayStmt(db, now),
  ]);
  return {
    downloads: (n!.results[0] as { n: number }).n,
    rowsRead: (rows!.results[0] as { download_rows: number } | undefined)?.download_rows ?? 0,
    stopAt: DOWNLOAD_ROWS_PER_DAY,
  };
}

export const isoOrNull = (t: number | null) => (t === null ? null : isoUtc(t));
