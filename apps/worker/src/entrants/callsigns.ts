/**
 * An account's callsigns (040): the primary, the approved aliases, and every callsign it has held.
 * An account is found by its primary or any approved alias (spec 040; ADR-0042 already lets
 * organisers search accounts by alias). Revoked aliases do not find it: someone else may hold the
 * callsign now.
 */

export interface ResolvedAccount {
  id: number;
  /** The primary callsign. */
  callsign: string;
  status: 'active' | 'suspended' | 'deleted';
  /** True when found under an approved alias rather than the primary. */
  viaAlias: boolean;
  /** When the account registered (epoch seconds). */
  createdAt: number;
}

/** The account whose primary or approved alias is `callsign`, or null. */
export async function resolveAccount(db: D1Database, callsign: string): Promise<ResolvedAccount | null> {
  const call = callsign.trim().toUpperCase();
  const r = await db
    .prepare(
      `SELECT p.id, p.callsign, p.status, p.created_at, 0 AS via FROM players p WHERE p.callsign = ?1
       UNION ALL
       SELECT p.id, p.callsign, p.status, p.created_at, 1 FROM player_aliases a JOIN players p ON p.id = a.player_id
        WHERE a.callsign = ?1 AND a.status = 'approved'
       ORDER BY 5 LIMIT 1`,
    )
    .bind(call)
    .first<{ id: number; callsign: string; status: ResolvedAccount['status']; created_at: number; via: number }>();
  return r ? { id: r.id, callsign: r.callsign, status: r.status, viaAlias: r.via === 1, createdAt: r.created_at } : null;
}

export interface AccountCallsigns {
  primary: string;
  /** Approved aliases, sorted. */
  approved: string[];
  /**
   * Every callsign the account has held, sorted: the primary, its alias rows of any status, and
   * its alias requests (which keep a revoked callsign after a re-approval deletes its row).
   */
  held: string[];
}

/** The account's callsigns, or null for an unknown player. One query. */
export async function accountCallsigns(db: D1Database, playerId: number): Promise<AccountCallsigns | null> {
  const rows = (
    await db
      .prepare(
        `SELECT callsign, 'primary' AS kind FROM players WHERE id = ?1
         UNION ALL SELECT callsign, CASE status WHEN 'approved' THEN 'approved' ELSE 'other' END FROM player_aliases WHERE player_id = ?1
         UNION ALL SELECT callsign, 'other' FROM alias_requests WHERE player_id = ?1`,
      )
      .bind(playerId)
      .all<{ callsign: string; kind: 'primary' | 'approved' | 'other' }>()
  ).results;
  const primary = rows.find((r) => r.kind === 'primary')?.callsign;
  if (!primary) return null;
  const approved = [...new Set(rows.filter((r) => r.kind === 'approved').map((r) => r.callsign))].sort();
  const held = [...new Set(rows.map((r) => r.callsign))].sort();
  return { primary, approved, held };
}

/**
 * 040 (research R9): an SQL condition, for an `audit_log` row aliased `a`, that is true when the row
 * concerns the account whose id is bound at `player` (such as `?1`): its target is a callsign the
 * account has held (primary, alias rows of any status, alias requests), or with `entryTargets`
 * `<contest>:<callsign>`. A callsign it held that another account holds now (as primary or approved
 * alias) counts only for rows whose `detail_json` names this account, so another member's history
 * never shows up here.
 */
export function heldAuditMatch(player: string, opts: { entryTargets: boolean }): string {
  const target = opts.entryTargets ? `(a.target = h.c OR a.target LIKE '%:' || h.c)` : 'a.target = h.c';
  return `EXISTS (
    SELECT 1 FROM (
      SELECT callsign AS c FROM players WHERE id = ${player}
      UNION SELECT callsign FROM player_aliases WHERE player_id = ${player}
      UNION SELECT callsign FROM alias_requests WHERE player_id = ${player}
    ) h
    WHERE ${target}
      AND (json_extract(a.detail_json, '$.player') = ${player}
           OR NOT (EXISTS (SELECT 1 FROM players o WHERE o.callsign = h.c AND o.id <> ${player})
                   OR EXISTS (SELECT 1 FROM player_aliases o WHERE o.callsign = h.c AND o.status = 'approved' AND o.player_id <> ${player}))))`;
}
