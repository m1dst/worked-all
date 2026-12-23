/**
 * The organiser's view of accounts (038 US1, US2; research R5–R7; contracts/http.md). Reads only:
 * every change goes through moderation.ts. Nothing here selects a key, token, verifier, QRZ key,
 * contact or picture (FR-005).
 */
import { isoUtc } from '@sdarc/radio-kit/ham';
import type { PlayerStatus } from './moderation.js';

export const PAGE_SIZE = 50;
export const Q_MAX = 20;
export const STATUSES: readonly PlayerStatus[] = ['active', 'suspended', 'deleted'];

const iso = (t: number | null | undefined) => (t === null || t === undefined ? null : isoUtc(t));

export interface AccountListRow {
  callsign: string;
  status: PlayerStatus;
  organiser: boolean;
  registeredAt: string | null;
  lastSeenAt: string | null;
  matchedAlias: string | null;
}

export interface AccountList {
  accounts: AccountListRow[];
  counts: Record<PlayerStatus, number>;
  page: number;
  pageSize: number;
  total: number;
}

/**
 * `q` (upper-cased, `A–Z 0–9 /` only, checked by the route) matches part of a callsign or of an
 * approved alias. `instr` rather than `LIKE`, so nothing in `q` is a wildcard.
 */
const MATCH = `(?1 = '' OR instr(p.callsign, ?1) > 0 OR EXISTS (
  SELECT 1 FROM player_aliases a WHERE a.player_id = p.id AND a.status = 'approved' AND instr(a.callsign, ?1) > 0))`;

export async function listAccounts(db: D1Database, input: { q: string; status: PlayerStatus | null; page: number }): Promise<AccountList> {
  const { q, status, page } = input;
  const [rows, counts] = await Promise.all([
    db
      .prepare(
        `SELECT p.callsign, p.status, p.created_at,
                EXISTS (SELECT 1 FROM organisers o WHERE o.player_id = p.id) AS organiser,
                (SELECT MAX(s.last_seen_at) FROM sessions s WHERE s.player_id = p.id) AS last_seen,
                CASE WHEN ?1 = '' OR instr(p.callsign, ?1) > 0 THEN NULL ELSE (
                  SELECT a.callsign FROM player_aliases a
                   WHERE a.player_id = p.id AND a.status = 'approved' AND instr(a.callsign, ?1) > 0
                   ORDER BY a.callsign LIMIT 1) END AS matched_alias
           FROM players p
          WHERE ${MATCH} AND (?2 = '' OR p.status = ?2)
          ORDER BY p.created_at DESC, p.callsign
          LIMIT ?3 OFFSET ?4`,
      )
      .bind(q, status ?? '', PAGE_SIZE, (page - 1) * PAGE_SIZE)
      .all<{ callsign: string; status: PlayerStatus; created_at: number; organiser: number; last_seen: number | null; matched_alias: string | null }>(),
    db.prepare(`SELECT p.status, COUNT(*) AS n FROM players p WHERE ${MATCH} GROUP BY p.status`).bind(q).all<{ status: PlayerStatus; n: number }>(),
  ]);
  const byStatus: Record<PlayerStatus, number> = { active: 0, suspended: 0, deleted: 0 };
  for (const c of counts.results) byStatus[c.status] = c.n;
  return {
    accounts: rows.results.map((r) => ({
      callsign: r.callsign,
      status: r.status,
      organiser: r.organiser === 1,
      registeredAt: iso(r.created_at),
      lastSeenAt: iso(r.last_seen),
      matchedAlias: r.matched_alias,
    })),
    counts: byStatus,
    page,
    pageSize: PAGE_SIZE,
    total: byStatus.active + byStatus.suspended + byStatus.deleted,
  };
}
