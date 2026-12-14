/**
 * 032: one page of QRZ records into the member's contacts (research R3, R7; FR-006, FR-008, FR-008b,
 * FR-008c, FR-008f). The page goes through the same parser and scoring store as a file upload, as
 * one import of one batch with source `qrz:<callsign>`, so pulled contacts score exactly as
 * uploaded ones. Records that can't count in a scheme open to the member are refused by the store
 * and kept nowhere; only the page's highest log id is remembered.
 */
import { recordToQsoInput } from '@sdarc/radio-kit/adif';
import { handleImportBatch, type ImportBatchRequest } from '@sdarc/radio-kit/imports';
import { qrzRecords } from '@sdarc/radio-kit/qrz';
import type { RefStore } from '../refdata/d1-store.js';
import { RECORDS_PER_BATCH } from '../scoring/limits.js';
import { createScoringStore, type ContestOutcome } from '../scoring/store.js';
import { deleteLogidsStmt, excludeIfOrphaned, linkRecords, queueQrzRescore, removedFingerprints, replacedFingerprints, type LogidPair } from './records.js';

/** Records asked of QRZ per request: one page is one import batch (R3; T020 may lower it). */
export const QRZ_PAGE = RECORDS_PER_BATCH;

/** Station problems: the record was logged as someone the member isn't. */
const MISMATCH = new Set(['STATION_MISMATCH']);

export interface PageLink {
  id: number;
  player_id: number;
  callsign: string;
}

export interface PageContext {
  /** The member's registered callsign (the store resolves stations against it and their aliases). */
  playerCallsign: string;
  now: number;
  /** Unique per page fetched (an import token, `[A-Za-z0-9-]{8,64}`); the same token is the same import. */
  importToken: string;
}

export interface PageResult {
  importId: string;
  fetched: number;
  /** New contacts stored. */
  added: number;
  /** Already held (or twice in the page). */
  duplicate: number;
  /** Logged as a station the member doesn't hold. */
  mismatched: number;
  /** Outside every scheme open to the member: dropped (FR-008f). */
  dropped: number;
  /** Refused as unreadable: no date, band or mode, and the like. */
  unreadable: number;
  /** Contacts set aside because their QRZ record changed into another contact (R7). */
  changed: number;
  highestLogid: number;
  contests: ContestOutcome[];
}

/** Records with neither STATION_CALLSIGN nor OPERATOR were logged as the link's callsign. */
function inputsOf(adif: string, callsign: string) {
  return qrzRecords(adif).map(({ logid, record }) => {
    const q = recordToQsoInput(record, { extended: true });
    if (!q.station && !q.operator) q.station = callsign;
    return { logid, q };
  });
}

export async function processPage(db: D1Database, refStore: RefStore, link: PageLink, adif: string, ctx: PageContext): Promise<PageResult> {
  const records = inputsOf(adif, link.callsign);
  const store = createScoringStore(db, refStore, { playerId: link.player_id, callsign: ctx.playerCallsign }, ctx.now);
  const req: ImportBatchRequest = {
    importToken: ctx.importToken,
    batchIndex: 0,
    batchCount: 1,
    mode: 'merge',
    scopes: [],
    source: `qrz:${link.callsign}`,
    records: records.map((r) => r.q),
  };
  const r = await handleImportBatch(db, req, { playerId: link.player_id, now: ctx.now }, store);

  const highestLogid = records.reduce((m, x) => Math.max(m, x.logid), 0);
  const counts = { mismatched: 0, dropped: 0, unreadable: 0 };
  for (const x of r.rejections) {
    if (MISMATCH.has(x.code)) counts.mismatched++;
    else if (x.code === 'OUTSIDE_OPEN_CONTESTS') counts.dropped++;
    else counts.unreadable++;
  }
  const base = {
    importId: r.status.id,
    fetched: records.length,
    added: r.batch.accepted,
    duplicate: r.batch.duplicate,
    ...counts,
    highestLogid,
    contests: r.batch.alreadyReceived ? [] : store.outcomes(),
  };
  if (r.batch.alreadyReceived) return { ...base, changed: 0 };

  // FR-008b: which log id brought which contact. An edited record (a known log id, a new
  // fingerprint) replaces its contact; the old one is set aside unless something still sends it.
  // A refused record (now another station's, say) whose log id the site holds no longer sends
  // that contact: its row goes, and the contact is set aside as for a deletion.
  const fps = store.fingerprints();
  const pairs: LogidPair[] = [];
  const refused: number[] = [];
  records.forEach((x, i) => {
    const fp = fps.get(i);
    if (fp) pairs.push([x.logid, fp]);
    else refused.push(x.logid);
  });
  const [replaced, gone] = await Promise.all([replacedFingerprints(db, link.id, pairs), removedFingerprints(db, link.id, refused)]);
  const old = [...new Set([...replaced, ...gone])];
  const writes: D1PreparedStatement[] = [];
  if (pairs.length) writes.push(linkRecords(db, link, pairs));
  if (gone.length) writes.push(deleteLogidsStmt(db, link.id, refused));
  if (old.length) writes.push(excludeIfOrphaned(db, link.player_id, old, r.status.id, ctx.now), queueQrzRescore(db, link.player_id, ctx.now));
  if (writes.length) await db.batch(writes);
  return { ...base, changed: old.length };
}
