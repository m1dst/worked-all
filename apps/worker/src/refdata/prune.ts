/**
 * The weekly prune (contracts/scheduled-jobs.md; FR-033). Deletes country-file versions older
 * than 180 days that no contest has used or is pinned to (never the latest), staging left stuck
 * for more than 7 days, and rescore requests done more than 90 days ago.
 */
import type { RefStore } from './d1-store.js';
import type { JobResult } from './jobs.js';

const DAY = 86_400;
export const KEEP_VERSIONS_DAYS = 180;
export const KEEP_DONE_RESCORES_DAYS = 90;
export const STUCK_STAGING_DAYS = 7;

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
  await store.batch(writes);
  return { outcome: 'ok', counts: { versions: old.length, staging: stuck ? 1 : 0 } };
}
