/**
 * 032: which QRZ record brought which stored contact (data-model.md qrz_records; research R7;
 * FR-008b, FR-008c). Each function returns one statement for the caller's batch. Pairs travel as one
 * JSON parameter, so 500 of them stay well under D1's 100 bound parameters.
 */
import { playerRescoreStmt } from '../entries/service.js';

/** [QRZ log id, contact fingerprint]. */
export type LogidPair = readonly [number, string];

/**
 * Upserts `qrz_records` for pairs whose contact the member holds; an edited record takes its new
 * fingerprint. Pairs for contacts that weren't stored (dropped records, FR-008f) leave no row.
 */
export function linkRecords(db: D1Database, link: { id: number; player_id: number }, pairs: readonly LogidPair[]): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO qrz_records (link_id, logid, player_id, fingerprint)
       SELECT ?1, json_extract(j.value, '$[0]'), ?2, json_extract(j.value, '$[1]') FROM json_each(?3) j
        WHERE EXISTS (SELECT 1 FROM contacts c WHERE c.player_id = ?2 AND c.fingerprint = json_extract(j.value, '$[1]'))
       ON CONFLICT (link_id, logid) DO UPDATE SET fingerprint = excluded.fingerprint`,
    )
    .bind(link.id, link.player_id, JSON.stringify(pairs));
}

/**
 * Sets aside (per scheme open for uploads, for the period the contact falls in) the given contacts
 * that nothing still sends: no `qrz_records` row from any link, not entered by hand, and neither
 * their first nor their last import from anything but QRZ. Run after the records' rows are gone.
 * A later upload of the same contact lifts the exclusion, as for a replace upload.
 */
export function excludeIfOrphaned(
  db: D1Database,
  playerId: number,
  fingerprints: readonly string[],
  importId: string | null,
  now: number,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT OR IGNORE INTO contact_exclusions (player_id, contest_id, fingerprint, created_at, import_id)
       SELECT c.player_id, k.id, c.fingerprint, ?3, ?4 FROM contacts c
         JOIN contests k ON k.status IN ('published', 'open', 'closed') AND ?3 < k.uploads_close_at AND c.qso_at >= k.starts_at AND c.qso_at < k.ends_at
        WHERE c.player_id = ?1 AND c.fingerprint IN (SELECT value FROM json_each(?2)) AND c.hand_entered = 0
          AND NOT EXISTS (SELECT 1 FROM qrz_records r WHERE r.player_id = c.player_id AND r.fingerprint = c.fingerprint)
          AND NOT EXISTS (SELECT 1 FROM imports i WHERE i.id IN (c.first_import_id, c.last_import_id) AND (i.source IS NULL OR i.source NOT LIKE 'qrz:%'))`,
    )
    .bind(playerId, JSON.stringify(fingerprints), now, importId);
}

/** An `entrant` re-score (cause `qrz`) for the member's entries in schemes still open for uploads. */
export const queueQrzRescore = (db: D1Database, playerId: number, now: number): D1PreparedStatement => playerRescoreStmt(db, playerId, 'qrz', now, true);
