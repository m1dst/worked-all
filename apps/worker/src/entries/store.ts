/** Reading entries (004 data-model `entries`). */
import { isoUtc } from '@sdarc/radio-kit/ham';
import type { Contest } from '@worked-all/rules-engine';

export interface EntryRow {
  contest_id: string;
  player_id: number;
  status: 'incomplete' | 'active' | 'withdrawn';
  grp: string | null;
  declarations_json: string;
  entered_at: number;
  entered_by: 'entrant' | 'auto' | 'organiser';
  first_upload_at: number | null;
  withdrawn_at: number | null;
  withdrawn_by: string | null;
}

export async function getEntry(db: D1Database, contestId: string, playerId: number): Promise<EntryRow | null> {
  return db
    .prepare(
      'SELECT contest_id, player_id, status, grp, declarations_json, entered_at, entered_by, first_upload_at, withdrawn_at, withdrawn_by FROM entries WHERE contest_id = ?1 AND player_id = ?2',
    )
    .bind(contestId, playerId)
    .first<EntryRow>();
}

/** Whether each declaration is locked for the entrant (FR-019). */
export function locksFor(contest: Contest, firstUploadAt: number | null, uploadsCloseAt: number, now: number): Record<string, boolean> {
  const closed = now >= uploadsCloseAt;
  return Object.fromEntries((contest.entry.declarations ?? []).map((d) => [d.id, closed || (d.lock === 'on-first-upload' && firstUploadAt !== null)]));
}

export interface EntrySummary {
  contestId: string;
  title: string;
  status: EntryRow['status'];
  group: string | null;
  declarations: Record<string, string>;
  enteredAt: string;
  firstUploadAt: string | null;
  locked: Record<string, boolean>;
}

export function summarise(row: EntryRow, title: string, contest: Contest, uploadsCloseAt: number, now: number): EntrySummary {
  return {
    contestId: row.contest_id,
    title,
    status: row.status,
    group: row.grp,
    declarations: JSON.parse(row.declarations_json) as Record<string, string>,
    enteredAt: isoUtc(row.entered_at),
    firstUploadAt: row.first_upload_at === null ? null : isoUtc(row.first_upload_at),
    locked: locksFor(contest, row.first_upload_at, uploadsCloseAt, now),
  };
}

export async function entrySummaries(db: D1Database, playerId: number, now: number): Promise<EntrySummary[]> {
  const rows = await db
    .prepare(
      `SELECT e.contest_id, e.player_id, e.status, e.grp, e.declarations_json, e.entered_at, e.entered_by, e.first_upload_at, e.withdrawn_at, e.withdrawn_by,
              c.title, c.rules_json, c.uploads_close_at
         FROM entries e JOIN contests c ON c.id = e.contest_id WHERE e.player_id = ?1 ORDER BY c.starts_at, c.id`,
    )
    .bind(playerId)
    .all<EntryRow & { title: string; rules_json: string; uploads_close_at: number }>();
  return rows.results.map((r) => summarise(r, r.title, JSON.parse(r.rules_json) as Contest, r.uploads_close_at, now));
}

/** Entrants eligible for a contest's leaderboards (006): active entries only (FR-022; FR-018 excludes incomplete ones). */
export async function activeEntries(db: D1Database, contestId: string) {
  const r = await db
    .prepare(
      `SELECT e.player_id, p.callsign, e.grp, e.declarations_json, e.first_upload_at FROM entries e JOIN players p ON p.id = e.player_id
        WHERE e.contest_id = ?1 AND e.status = 'active' AND p.status <> 'deleted' ORDER BY p.callsign`,
    )
    .bind(contestId)
    .all<{ player_id: number; callsign: string; grp: string | null; declarations_json: string; first_upload_at: number | null }>();
  return r.results.map((x) => ({
    playerId: x.player_id,
    callsign: x.callsign,
    group: x.grp,
    declarations: JSON.parse(x.declarations_json) as Record<string, string>,
    firstUploadAt: x.first_upload_at,
  }));
}

/** Approved aliases of a player. */
export async function aliasesOf(db: D1Database, playerId: number): Promise<string[]> {
  const r = await db
    .prepare("SELECT callsign FROM player_aliases WHERE player_id = ?1 AND status = 'approved' ORDER BY callsign")
    .bind(playerId)
    .all<{ callsign: string }>();
  return r.results.map((x) => x.callsign);
}
