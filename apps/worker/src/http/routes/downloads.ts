/**
 * 035: a member's whole log as ADIF (contracts/http.md). The Worker hands over pages of contacts;
 * the browser writes the file. A start checks, in order: session, origin, the switch, the day's
 * share of reads, that there is anything to download, then the member's hourly limit (research R6).
 * Every page checks the switch and the day's share again, so switching off stops a running download.
 */
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { assertSameOrigin, jsonResponse, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import {
  contactDownloadsOf,
  contactDownloadsStmt,
  decodeCursor,
  downloadOf,
  DOWNLOAD_COLUMNS,
  downloadRowsTodayStmt,
  liveDownloadStmt,
  markPageStmt,
  pageOf,
  pageStmt,
  quotaResumesAt,
  recordDownloadRowsStmt,
  setContactDownloadsStmts,
  spanOf,
  startDownloadStmts,
} from '../../downloads/contacts.js';
import type { WorkerEnv } from '../../env.js';
import { auth, LIMITS } from '../../identity.js';
import { organiserWrite, reasonOf } from '../../organisers/guard.js';
import { codes } from '../errors.js';

type Gate = { value_json: string } | undefined;

/** Refuses when switched off or when today's share of reads is used up. */
function checkGate(setting: Gate, rows: { download_rows: number } | undefined, now: number): void {
  if (!contactDownloadsOf(setting?.value_json)) throw codes.fail('DOWNLOADS_OFF', 'Contact downloads are switched off for now.');
  const resumesAt = quotaResumesAt(rows?.download_rows, now);
  if (resumesAt !== null)
    throw codes.fail('QUOTA_EXCEEDED', "Downloads have used today's share of the club's free allowance. Please try again after 00:00 UTC.", {
      resumesAt: isoUtc(resumesAt),
    });
}

async function start(c: RequestContext<WorkerEnv>): Promise<Response> {
  assertSameOrigin(c);
  const p = await auth.requireSession(c, { allowSuspended: true });
  const db = c.env.DB;
  const [setting, rows] = await db.batch([contactDownloadsStmt(db), downloadRowsTodayStmt(db, c.now)]);
  checkGate(setting!.results[0] as Gate, rows!.results[0] as { download_rows: number } | undefined, c.now);
  const span = await spanOf(db, p.playerId);
  if (!span) return jsonResponse({ id: null, callsign: p.callsign, asOf: isoUtc(c.now), expiresAt: null, first: null, last: null }, { status: 201 });
  await consumeLimit(db, LIMITS.contactDownload, String(p.playerId), c.now);
  const { download, stmts } = startDownloadStmts(db, { playerId: p.playerId, callsign: p.callsign, now: c.now });
  await db.batch(stmts);
  return jsonResponse(
    {
      id: download.id,
      callsign: p.callsign,
      asOf: isoUtc(download.asOf),
      expiresAt: isoUtc(download.expiresAt),
      first: isoUtc(span.first),
      last: isoUtc(span.last),
    },
    { status: 201 },
  );
}

async function page(c: RequestContext<WorkerEnv>): Promise<Response> {
  const p = await auth.requireSession(c, { allowSuspended: true });
  const db = c.env.DB;
  const id = c.params.id ?? '';
  const afterParam = new URL(c.request.url).searchParams.get('after');
  const after = afterParam === null ? null : decodeCursor(afterParam);
  if (afterParam !== null && after === null) throw codes.fail('VALIDATION_FAILED', 'That is not a page of this download.', { field: 'after' });
  const [row, setting, rows] = await db.batch([liveDownloadStmt(db, id, p.playerId, c.now), contactDownloadsStmt(db), downloadRowsTodayStmt(db, c.now)]);
  const d = downloadOf(row!.results[0] as Parameters<typeof downloadOf>[0]);
  if (!d) throw codes.fail('NOT_FOUND', 'That download has finished or expired. Please start again.');
  checkGate(setting!.results[0] as Gate, rows!.results[0] as { download_rows: number } | undefined, c.now);
  // Arrays, not objects: less CPU and fewer bytes (research R4). `.raw()` carries no meta, so the
  // ledger counts the rows the page returned; over the index that is the rows it read (T021 checks).
  const raw = await pageStmt(db, d, after).raw();
  const pg = pageOf(raw as unknown[][]);
  await db.batch([markPageStmt(db, d, pg.rows.length, pg.next === null, c.now), recordDownloadRowsStmt(db, raw.length, c.now)]);
  return jsonResponse({ columns: DOWNLOAD_COLUMNS, rows: pg.rows, next: pg.next });
}

async function setSwitch(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { o, body } = await organiserWrite(c);
  if (typeof body.enabled !== 'boolean') throw codes.fail('VALIDATION_FAILED', 'Switch contact downloads on or off?', { field: 'enabled' });
  const reason = reasonOf(body);
  await c.env.DB.batch(setContactDownloadsStmts(c.env.DB, body.enabled, { actor: o.actor.prefixed, reason, now: c.now }));
  return jsonResponse({ contactDownloads: body.enabled ? 'on' : 'off' });
}

export function registerDownloadRoutes(router: Router<WorkerEnv>): void {
  router.post('/me/contacts/download', start);
  router.get('/me/contacts/download/:id', page);
  router.post('/organiser/downloads/contacts', setSwitch);
}
