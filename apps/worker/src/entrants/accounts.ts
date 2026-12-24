/**
 * The organiser's view of accounts (038 US1, US2; research R5–R7; contracts/http.md). Reads only:
 * every change goes through moderation.ts. Nothing here selects a key, token, verifier, QRZ key,
 * contact or picture (FR-005).
 */
import { isoUtc } from '@sdarc/radio-kit/ham';
import { entrySummaries } from '../entries/store.js';
import { heldAuditMatch, resolveAccount } from './callsigns.js';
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

// ── one account (US2) ──────────────────────────────────────────────────────────────────────

/** The audit actions an account's history shows (research R6). */
export const HISTORY_ACTIONS = [
  'entrant.suspend',
  'entrant.restore',
  'entrant.delete',
  'recovery.issue',
  'organiser.grant',
  'organiser.remove',
  // 040: a primary callsign switch
  'entrant.primary',
] as const;
const HISTORY_LIMIT = 50;

export type ActionRefusal = 'self' | 'target_organiser' | 'not_active' | 'not_suspended' | 'already_deleted';
export type AccountAction = { allowed: true } | { allowed: false; why: ActionRefusal };

/** Who did it, as the account page says it: a callsign, "command line" or "member". */
export function historyBy(actor: string): string {
  if (actor.startsWith('entrant:')) return 'member';
  const name = actor.startsWith('organiser:') ? actor.slice('organiser:'.length) : actor;
  return name === 'organiser' ? 'command line' : name;
}

/** What this organiser may do to the account; the server checks again on every write (moderation.ts). */
export function allowedActions(a: { status: PlayerStatus; organiser: boolean; you: boolean }): Record<'suspend' | 'restore' | 'delete', AccountAction> {
  const no = (why: ActionRefusal): AccountAction => ({ allowed: false, why });
  const yes: AccountAction = { allowed: true };
  if (a.status === 'deleted') return { suspend: no('already_deleted'), restore: no('already_deleted'), delete: no('already_deleted') };
  if (a.you) return { suspend: no('self'), restore: no('self'), delete: no('self') };
  return {
    suspend: a.status !== 'active' ? no('not_active') : a.organiser ? no('target_organiser') : yes,
    // Restoring a suspended organiser only gives an organiser back (data-model.md).
    restore: a.status === 'suspended' ? yes : no('not_suspended'),
    delete: a.organiser ? no('target_organiser') : yes,
  };
}

/**
 * The contests a delete would affect, from the same contest statuses as `deleteAccountStmts`:
 * open, closed and judging contests are rescored without the account; other contests that aren't
 * final (draft, published) have the entry withdrawn; final results stay. An entry already
 * withdrawn changes nothing, so it is in none of the lists.
 */
export async function deletionPreview(db: D1Database, playerId: number) {
  const rows = await db
    .prepare(
      `SELECT c.id, c.title, c.status FROM entries e JOIN contests c ON c.id = e.contest_id
        WHERE e.player_id = ?1 AND e.status <> 'withdrawn' ORDER BY c.starts_at, c.id`,
    )
    .bind(playerId)
    .all<{ id: string; title: string; status: string }>();
  const rescored = rows.results.filter((c) => ['open', 'closed', 'judging'].includes(c.status));
  return {
    rescored,
    withdrawn: rows.results.filter((c) => ['draft', 'published'].includes(c.status)).map(({ id, title }) => ({ id, title })),
    kept: rows.results.filter((c) => c.status === 'final').map(({ id, title }) => ({ id, title })),
  };
}

export async function accountDetail(db: D1Database, callsign: string, viewer: { playerId: number }, now: number) {
  // 040: the primary or an approved alias finds the account; the page shows the primary.
  const found = await resolveAccount(db, callsign);
  if (!found) return null;
  const p = { id: found.id, callsign: found.callsign, status: found.status as PlayerStatus, created_at: found.createdAt };
  const [organiser, sessions, aliases, requests, entries, uploads, history, deletion] = await Promise.all([
    db.prepare('SELECT 1 AS x FROM organisers WHERE player_id = ?1').bind(p.id).first(),
    db
      .prepare(
        `SELECT MAX(last_seen_at) AS last_seen,
                SUM(CASE WHEN revoked_at IS NULL AND expires_at > ?2 THEN 1 ELSE 0 END) AS live
           FROM sessions WHERE player_id = ?1`,
      )
      .bind(p.id, now)
      .first<{ last_seen: number | null; live: number | null }>(),
    db.prepare('SELECT callsign, status FROM player_aliases WHERE player_id = ?1 ORDER BY callsign').bind(p.id).all<{ callsign: string; status: string }>(),
    db
      .prepare(
        'SELECT callsign, status, requested_at, decided_at, reason FROM alias_requests WHERE player_id = ?1 ORDER BY requested_at DESC, id DESC LIMIT 50',
      )
      .bind(p.id)
      .all<{ callsign: string; status: string; requested_at: number; decided_at: number | null; reason: string | null }>(),
    entrySummaries(db, p.id, now),
    db
      .prepare(
        `SELECT created_at, completed_at, source, mode, status, records_received, records_accepted, records_duplicate, records_rejected, records_removed
           FROM imports WHERE player_id = ?1 ORDER BY created_at DESC, id DESC LIMIT 50`,
      )
      .bind(p.id)
      .all<{
        created_at: number;
        completed_at: number | null;
        source: string | null;
        mode: string;
        status: string;
        records_received: number;
        records_accepted: number;
        records_duplicate: number;
        records_rejected: number;
        records_removed: number;
      }>(),
    db
      .prepare(
        // 040: rows under any callsign the account has held, not just the primary (research R9).
        `SELECT a.at, a.actor, a.action, a.reason FROM audit_log a
          WHERE a.action IN (${HISTORY_ACTIONS.map((_, i) => `?${i + 2}`).join(', ')}) AND ${heldAuditMatch('?1', { entryTargets: false })}
          ORDER BY a.at DESC, a.id DESC LIMIT ${HISTORY_LIMIT}`,
      )
      .bind(p.id, ...HISTORY_ACTIONS)
      .all<{ at: number; actor: string; action: string; reason: string | null }>(),
    deletionPreview(db, p.id),
  ]);
  const account = {
    callsign: p.callsign,
    status: p.status,
    organiser: !!organiser,
    you: p.id === viewer.playerId,
    registeredAt: iso(p.created_at),
    lastSeenAt: iso(sessions?.last_seen),
    liveSessions: sessions?.live ?? 0,
  };
  return {
    account,
    aliases: aliases.results,
    aliasRequests: requests.results.map((r) => ({
      callsign: r.callsign,
      status: r.status,
      requestedAt: iso(r.requested_at),
      decidedAt: iso(r.decided_at),
      reason: r.reason,
    })),
    entries: entries.map((e) => ({ contestId: e.contestId, title: e.title, status: e.status, group: e.group, declarations: e.declarations })),
    uploads: uploads.results.map((u) => ({
      at: iso(u.created_at),
      completedAt: iso(u.completed_at),
      source: u.source,
      mode: u.mode,
      status: u.status,
      received: u.records_received,
      accepted: u.records_accepted,
      duplicate: u.records_duplicate,
      rejected: u.records_rejected,
      removed: u.records_removed,
    })),
    history: history.results.map((h) => ({ at: iso(h.at), action: h.action, by: historyBy(h.actor), reason: h.reason })),
    deletion,
    actions: allowedActions(account),
  };
}
