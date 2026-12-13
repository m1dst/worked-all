/**
 * 030 `GET /organiser/activity/schemes/:id` (contracts/http.md; US2): one scheme's figures and its
 * weeks, including members whose score went up (research R10a). One D1 batch; null for an unknown
 * or draft scheme.
 */
import { schemeFigures, schemeWeeks, type SchemeFigures, type WeekRow } from './overview.js';

export interface SchemeView extends SchemeFigures {
  weeks: WeekRow[];
}

export async function activitySchemeView(db: D1Database, id: string, now: number): Promise<SchemeView | null> {
  const [contest, entries, weeks] = await db.batch([
    db.prepare("SELECT id, title, status, starts_at, ends_at, uploads_close_at FROM contests WHERE id = ?1 AND status <> 'draft'").bind(id),
    db
      .prepare(
        "SELECT COUNT(*) AS entrants, COUNT(e.first_upload_at) AS uploaded FROM entries e JOIN players p ON p.id = e.player_id AND p.status = 'active' WHERE e.status = 'active' AND e.contest_id = ?1",
      )
      .bind(id),
    db.prepare('SELECT contest_id, week, uploads, uploaders, accepted, removed, hand, improved FROM activity_weeks WHERE contest_id = ?1').bind(id),
  ]);
  const c = contest!.results[0] as Parameters<typeof schemeFigures>[0] | undefined;
  if (!c) return null;
  const rows = weeks!.results as Parameters<typeof schemeWeeks>[0];
  return { ...schemeFigures(c, entries!.results[0] as { entrants: number; uploaded: number }, rows, now), weeks: schemeWeeks(rows, c, now) };
}
