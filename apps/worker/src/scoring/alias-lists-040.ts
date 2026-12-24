/**
 * 040 (research R6, FR-009a): the one-off re-score that follows the change "club lists count an
 * entrant's approved other callsigns". The first scheduled run after the deploy queues, for every
 * contest still being scored, a list re-score of all its entries and a public changelog entry; when
 * the re-score finishes, `completeRequests` appends how many entrants' totals changed.
 *
 * Not a migration: restore checks row counts against the backup, and a migration that added rows
 * to existing tables would make every pre-040 backup report differences. The setting makes it run
 * once; restoring a backup from before the step repeats it once, which is right for that data.
 */

export const ALIAS_LISTS_SETTING = 'scoring.alias-lists-040';
export const ALIAS_LISTS_TEXT = "Club lists now also count an entrant's approved other callsigns.";

/** Contests whose scores may still change (final, published and draft contests are left alone). */
const LIVE = "status IN ('open', 'closed', 'judging')";
const NOT_DONE = 'NOT EXISTS (SELECT 1 FROM settings WHERE key = ?1)';

/**
 * Queues the 040 re-score unless it has been queued before. Costs one read once done. Every write
 * is guarded on the setting's absence in one batch, so two overlapping runs queue it once.
 * Returns the number of contests queued.
 */
export async function queueAliasListRescore(db: D1Database, now: number): Promise<number> {
  const done = await db.prepare('SELECT 1 FROM settings WHERE key = ?1').bind(ALIAS_LISTS_SETTING).first();
  if (done) return 0;
  const [changelog] = await db.batch([
    db
      .prepare(
        `INSERT INTO changelog_entries (contest_id, at, kind, text, detail_json)
         SELECT id, ?2, 'list', ?3, ?4 FROM contests WHERE ${LIVE} AND ${NOT_DONE} ORDER BY id`,
      )
      .bind(ALIAS_LISTS_SETTING, now, ALIAS_LISTS_TEXT, JSON.stringify({ version: 'aliases@040' })),
    db
      .prepare(
        `INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at)
         SELECT id, 'list', ?3, ?2 FROM contests WHERE ${LIVE} AND ${NOT_DONE} ORDER BY id`,
      )
      .bind(ALIAS_LISTS_SETTING, now, JSON.stringify({ list: 'aliases', revision: '040' })),
    db
      .prepare(`INSERT INTO settings (key, value_json, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO NOTHING`)
      .bind(ALIAS_LISTS_SETTING, JSON.stringify({ queuedAt: now }), now),
  ]);
  return changelog?.meta.changes ?? 0;
}
