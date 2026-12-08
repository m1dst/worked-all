/**
 * The minimal contest registry (004 research R7, data-model `contests`): what entry needs to know.
 * Feature 007 drives status transitions; 003's `contest_refdata` keeps the reference-data policy
 * and is written in the same batch, with the status mapped to its three values.
 */
import type { Contest } from '@worked-all/rules-engine';

export type ContestStatus = 'draft' | 'published' | 'open' | 'closed' | 'judging' | 'final';
export const CONTEST_STATUSES: readonly ContestStatus[] = ['draft', 'published', 'open', 'closed', 'judging', 'final'];

export interface ContestRow {
  id: string;
  title: string;
  status: ContestStatus;
  rules_json: string;
  rules_hash: string;
  starts_at: number;
  ends_at: number;
  uploads_close_at: number;
}

export interface LoadedContest {
  row: ContestRow;
  contest: Contest;
}

/** 003's `contest_refdata.status` has three values. */
export function refdataStatus(s: ContestStatus): 'draft' | 'open' | 'closed' {
  return s === 'draft' || s === 'published' ? 'draft' : s === 'open' ? 'open' : 'closed';
}

export async function getContest(db: D1Database, id: string): Promise<LoadedContest | null> {
  const row = await db
    .prepare('SELECT id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at FROM contests WHERE id = ?1')
    .bind(id)
    .first<ContestRow>();
  return row ? { row, contest: JSON.parse(row.rules_json) as Contest } : null;
}

/** Contests the public may see and enter: published, open, or closed with uploads still accepted. */
export async function listPublic(db: D1Database): Promise<ContestRow[]> {
  const r = await db
    .prepare(
      "SELECT id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at FROM contests WHERE status IN ('published', 'open', 'closed') ORDER BY starts_at, id",
    )
    .all<ContestRow>();
  return r.results;
}

/** Entrants may enter, change and withdraw while the contest is published, open or closed, until uploads close (FR-015). */
export function entryOpen(row: Pick<ContestRow, 'status' | 'uploads_close_at'>, now: number): boolean {
  return (row.status === 'published' || row.status === 'open' || row.status === 'closed') && now < row.uploads_close_at;
}

export function putContestStmt(
  db: D1Database,
  c: {
    id: string;
    title: string;
    status: ContestStatus;
    rulesJson: string;
    rulesHash: string;
    startsAt: number;
    endsAt: number;
    uploadsCloseAt: number;
    now: number;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)
       ON CONFLICT (id) DO UPDATE SET title = ?2, status = ?3, rules_json = ?4, rules_hash = ?5, starts_at = ?6, ends_at = ?7, uploads_close_at = ?8, updated_at = ?9`,
    )
    .bind(c.id, c.title, c.status, c.rulesJson, c.rulesHash, c.startsAt, c.endsAt, c.uploadsCloseAt, c.now);
}
