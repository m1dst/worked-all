/**
 * The weekly prune (contracts/scheduled-jobs.md; FR-033). Deletes country-file versions older
 * than 180 days that no contest has used or is pinned to (never the latest), staging left stuck
 * for more than 7 days, and rescore requests done more than 90 days ago.
 *
 * 004 (FR-034, research R14): also clears sign-in leftovers, at most 1,000 rows of each per run:
 * sessions that expired or were revoked more than 7 days ago, rate-limit windows older than a day,
 * and recovery codes past their expiry (revoked, so they can never be redeemed).
 */
import type { RefStore } from './d1-store.js';
import type { JobResult } from './jobs.js';

const DAY = 86_400;
export const KEEP_VERSIONS_DAYS = 180;
export const KEEP_DONE_RESCORES_DAYS = 90;
export const STUCK_STAGING_DAYS = 7;
export const KEEP_ENDED_SESSIONS_DAYS = 7;
export const PRUNE_BATCH = 1000;

export async function pruneJob(c: { store: RefStore; now: number }): Promise<JobResult> {
  const { store, now } = c;
  const versions = await store.listVersions();
  const latest = versions.at(-1)?.id;
  const inUse = await store.versionsInUse();
  const old = versions.filter((v) => v.id !== latest && !inUse.has(v.id) && v.retrievedAt < now - KEEP_VERSIONS_DAYS * DAY).map((v) => v.id);

  const writes: D1PreparedStatement[] = [];
  if (old.length) {
    const marks = old.map(() => '?').join(', ');
    // A kept version may name a pruned one as its predecessor; its summary still records which.
    writes.push(store.db.prepare(`UPDATE country_file_versions SET previous_id = NULL WHERE previous_id IN (${marks})`).bind(...old));
    for (const id of old) writes.push(store.deleteVersionStmt(id));
  }
  const staging = await store.getStaging();
  const stuck = !!staging && staging.retrievedAt < now - STUCK_STAGING_DAYS * DAY;
  if (stuck) writes.push(store.deleteStagingStmt());
  writes.push(store.db.prepare('DELETE FROM rescore_requests WHERE done_at IS NOT NULL AND done_at < ?').bind(now - KEEP_DONE_RESCORES_DAYS * DAY));
  // 006: cached public responses not refreshed for 30 days (they're rebuilt on demand), and
  // weekly rank snapshots beyond the last 8 per contest.
  writes.push(store.db.prepare('DELETE FROM public_cache WHERE created_at < ?').bind(now - 30 * DAY));
  // 024: organiser notices older than 180 days.
  writes.push(store.db.prepare('DELETE FROM organiser_notices WHERE at < ?').bind(now - 180 * DAY));
  // 032: a key kept on the site for a callsign the member no longer holds, after 30 days paused.
  const aliasGone = "SELECT id FROM qrz_links WHERE storage = 'site' AND paused = 'alias' AND paused_at < ?";
  writes.push(store.db.prepare(`DELETE FROM qrz_records WHERE link_id IN (${aliasGone})`).bind(now - 30 * DAY));
  writes.push(store.db.prepare(`DELETE FROM qrz_links WHERE id IN (${aliasGone})`).bind(now - 30 * DAY));
  // 031: newsletter issues older than 12 weeks (their HTML is the largest row the site keeps).
  writes.push(store.db.prepare('DELETE FROM newsletter_issues WHERE updated_at < ?').bind(now - 12 * 7 * DAY));
  // 030: activity staging rows of uploads abandoned while receiving (finished ones are folded and deleted).
  writes.push(
    store.db
      .prepare("DELETE FROM import_scheme_counts WHERE import_id IN (SELECT id FROM imports WHERE status = 'receiving' AND created_at < ?)")
      .bind(now - 2 * DAY),
  );
  writes.push(
    store.db.prepare(
      `DELETE FROM rank_snapshots WHERE week NOT IN (
         SELECT week FROM (SELECT DISTINCT contest_id, week FROM rank_snapshots) w
          WHERE w.contest_id = rank_snapshots.contest_id ORDER BY week DESC LIMIT 8)`,
    ),
  );
  const ended = now - KEEP_ENDED_SESSIONS_DAYS * DAY;
  const signIn = [
    store.db.prepare(`DELETE FROM sessions WHERE id IN (SELECT id FROM sessions WHERE expires_at < ?1 OR revoked_at < ?1 LIMIT ${PRUNE_BATCH})`).bind(ended),
    store.db.prepare(`DELETE FROM rate_limits WHERE bucket IN (SELECT bucket FROM rate_limits WHERE window_start < ?1 LIMIT ${PRUNE_BATCH})`).bind(now - DAY),
    store.db
      .prepare(
        `UPDATE credentials SET revoked_at = ?1 WHERE id IN (SELECT id FROM credentials WHERE kind = 'recovery_code' AND used_at IS NULL AND revoked_at IS NULL AND expires_at < ?1 LIMIT ${PRUNE_BATCH})`,
      )
      .bind(now),
    // 035: started contact downloads, kept 30 days for the organiser figures and the audit trail.
    store.db
      .prepare(`DELETE FROM contact_downloads WHERE id IN (SELECT id FROM contact_downloads WHERE started_at < ?1 LIMIT ${PRUNE_BATCH})`)
      .bind(now - 30 * DAY),
  ];
  const results = await store.db.batch([...writes, ...signIn]);
  const changed = (i: number) => results[writes.length + i]?.meta.changes ?? 0;
  return {
    outcome: 'ok',
    counts: {
      versions: old.length,
      staging: stuck ? 1 : 0,
      sessions: changed(0),
      rateLimits: changed(1),
      recoveryCodes: changed(2),
      contactDownloads: changed(3),
    },
  };
}
