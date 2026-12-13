/**
 * Organiser activity summaries (030 research R2–R4; data-model.md "The fold"; ADR-0031).
 *
 * While an upload is received, each batch stages, per scheme it touches, how many of its contacts
 * are new (`stageStmt`, run before the contacts are written). When the upload completes, one batch
 * folds it into `activity_weeks` (each scheme's week, and the `'*'` row that counts every upload
 * once) and `member_activity`, then deletes the staging rows (`foldStmts`). Hand-entered contacts
 * (`source = 'hand'`) count in `hand`, never as uploads. Nothing here reads `contacts` beyond the
 * one indexed lookup per staged fingerprint.
 */
import { isoWeek } from '../public/snapshot.js';
import { recordWrites } from '../scoring/usage.js';

const DAY = 86_400;

/** Monday 00:00 UTC of `now`'s ISO week. */
export function weekStart(now: number): number {
  const day = Math.floor(now / DAY);
  // 1970-01-01 was a Thursday: (day + 3) % 7 is 0 on Mondays.
  return (day - ((day + 3) % 7)) * DAY;
}

/** Stages one scheme's new contacts from a batch. Must run before the batch's contacts are written. */
export function stageStmt(db: D1Database, importId: string, playerId: number, contestId: string, fingerprints: readonly string[]): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO import_scheme_counts (import_id, contest_id, accepted)
       SELECT ?1, ?2, COUNT(*) FROM json_each(?4) j
        WHERE NOT EXISTS (SELECT 1 FROM contacts c WHERE c.player_id = ?3 AND c.fingerprint = j.value)
       ON CONFLICT (import_id, contest_id) DO UPDATE SET accepted = accepted + excluded.accepted`,
    )
    .bind(importId, contestId, playerId, JSON.stringify([...new Set(fingerprints)]));
}

/** Another completed upload (not a hand entry) by the same member since the week began, optionally touching `scheme`. */
const EARLIER = (scheme: string | null) => `EXISTS (
  SELECT 1 FROM imports p WHERE p.player_id = i.player_id AND p.id <> i.id AND p.status = 'completed'
     AND (p.source IS NULL OR p.source <> 'hand') AND p.created_at >= ?3 - ${7 * DAY} AND p.completed_at >= ?3
     ${scheme ? `AND EXISTS (SELECT 1 FROM json_each(p.affected_games_json) g WHERE g.value = ${scheme})` : ''})`;

const HAND = "(i.source IS NOT NULL AND i.source = 'hand')";

/** The statements folding a completed upload into the summaries, in order, for one batch. */
export function foldStmts(db: D1Database, importId: string, now: number): D1PreparedStatement[] {
  const week = isoWeek(now);
  const from = weekStart(now);
  return [
    // Each scheme the upload touched or replaced.
    db
      .prepare(
        `INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted, removed, hand)
         SELECT s.contest_id, ?2,
                CASE WHEN ${HAND} THEN 0 ELSE 1 END,
                CASE WHEN ${HAND} OR ${EARLIER('s.contest_id')} THEN 0 ELSE 1 END,
                CASE WHEN ${HAND} THEN 0 ELSE s.accepted END,
                (SELECT COUNT(*) FROM contact_exclusions x WHERE x.import_id = i.id AND x.contest_id = s.contest_id),
                CASE WHEN ${HAND} THEN s.accepted ELSE 0 END
           FROM (SELECT contest_id, accepted FROM import_scheme_counts WHERE import_id = ?1
                 UNION ALL
                 SELECT r.value, 0 FROM imports q, json_each(q.replace_games_json) r
                  WHERE q.id = ?1 AND r.value NOT IN (SELECT contest_id FROM import_scheme_counts WHERE import_id = ?1)) s
           JOIN imports i ON i.id = ?1
          WHERE true
         ON CONFLICT (contest_id, week) DO UPDATE SET
           uploads = uploads + excluded.uploads, uploaders = uploaders + excluded.uploaders, accepted = accepted + excluded.accepted,
           removed = removed + excluded.removed, hand = hand + excluded.hand`,
      )
      .bind(importId, week, from),
    // Every upload once, across all schemes.
    db
      .prepare(
        `INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted, removed, hand)
         SELECT '*', ?2,
                CASE WHEN ${HAND} THEN 0 ELSE 1 END,
                CASE WHEN ${HAND} OR ${EARLIER(null)} THEN 0 ELSE 1 END,
                CASE WHEN ${HAND} THEN 0 ELSE i.records_accepted END,
                i.records_removed,
                CASE WHEN ${HAND} THEN i.records_accepted ELSE 0 END
           FROM imports i WHERE i.id = ?1
         ON CONFLICT (contest_id, week) DO UPDATE SET
           uploads = uploads + excluded.uploads, uploaders = uploaders + excluded.uploaders, accepted = accepted + excluded.accepted,
           removed = removed + excluded.removed, hand = hand + excluded.hand`,
      )
      .bind(importId, week, from),
    db
      .prepare(
        `INSERT INTO member_activity (player_id, last_upload_at, uploads, last_source, hand)
         SELECT i.player_id,
                CASE WHEN ${HAND} THEN NULL ELSE ?2 END,
                CASE WHEN ${HAND} THEN 0 ELSE 1 END,
                CASE WHEN ${HAND} THEN NULL ELSE substr(i.source, 1, 60) END,
                CASE WHEN ${HAND} THEN i.records_accepted ELSE 0 END
           FROM imports i WHERE i.id = ?1
         ON CONFLICT (player_id) DO UPDATE SET
           last_upload_at = COALESCE(excluded.last_upload_at, last_upload_at),
           uploads = uploads + excluded.uploads,
           last_source = CASE WHEN excluded.uploads > 0 THEN excluded.last_source ELSE last_source END,
           hand = hand + excluded.hand`,
      )
      .bind(importId, now),
    db.prepare('DELETE FROM import_scheme_counts WHERE import_id = ?1').bind(importId),
  ];
}

/** Folds a completed upload and records the rows it wrote in the daily ledger. */
export async function foldUpload(db: D1Database, importId: string, now: number): Promise<void> {
  await recordWrites(db, await db.batch(foldStmts(db, importId, now)), now);
}

/**
 * 030 research R10a: one more member whose score in `contestId` went up this week, unless they
 * already have an `activity` row (006) for it this week. Run before this finish's activity rows.
 */
export function improvedStmt(db: D1Database, contestId: string, playerId: number, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO activity_weeks (contest_id, week, improved)
       SELECT ?1, ?3, 1 WHERE NOT EXISTS (SELECT 1 FROM activity a WHERE a.contest_id = ?1 AND a.player_id = ?2 AND a.at >= ?4)
       ON CONFLICT (contest_id, week) DO UPDATE SET improved = improved + 1`,
    )
    .bind(contestId, playerId, isoWeek(now), weekStart(now));
}
