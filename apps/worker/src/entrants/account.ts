/** The account page's data (004 FR-029): the entrant's own rows only. */
import { isoUtc } from '@sdarc/radio-kit/ham';
import { myWrapped } from '../wrapped/choice.js';
import { entrySummaries } from '../entries/store.js';
import { avatarState } from '../avatars/store.js';
import { stateJson } from '../http/routes/avatars.js';
import { SWITCH_INTERVAL } from './primary.js';

const iso = (t: number | null | undefined) => (t === null || t === undefined ? null : isoUtc(t));

export async function accountView(db: D1Database, playerId: number, currentSessionId: number | null, now: number) {
  const [player, aliases, requests, sessions, entries, wrapped] = await Promise.all([
    db
      .prepare(
        `SELECT p.created_at, i.primary_changed_at, i.fingerprint_callsign, n.kind AS notice_kind, n.detail_json AS notice_detail, n.reason AS notice_reason, n.at AS notice_at
           FROM players p LEFT JOIN player_identity i ON i.player_id = p.id LEFT JOIN account_notices n ON n.player_id = p.id
          WHERE p.id = ?1`,
      )
      .bind(playerId)
      .first<{
        created_at: number;
        primary_changed_at: number | null;
        fingerprint_callsign: string | null;
        notice_kind: string | null;
        notice_detail: string | null;
        notice_reason: string | null;
        notice_at: number | null;
      }>(),
    db.prepare('SELECT callsign, status FROM player_aliases WHERE player_id = ?1 ORDER BY callsign').bind(playerId).all<{ callsign: string; status: string }>(),
    db
      .prepare(
        'SELECT id, callsign, status, requested_at, decided_at, reason FROM alias_requests WHERE player_id = ?1 ORDER BY requested_at DESC, id DESC LIMIT 50',
      )
      .bind(playerId)
      .all<{ id: number; callsign: string; status: string; requested_at: number; decided_at: number | null; reason: string | null }>(),
    db
      .prepare(
        'SELECT id, created_at, last_seen_at, expires_at FROM sessions WHERE player_id = ?1 AND revoked_at IS NULL AND expires_at > ?2 ORDER BY created_at',
      )
      .bind(playerId, now)
      .all<{ id: number; created_at: number; last_seen_at: number; expires_at: number }>(),
    entrySummaries(db, playerId, now),
    myWrapped(db, playerId),
  ]);
  const avatar = stateJson(await avatarState(db, playerId));
  // 040 (FR-016): when the entrant may change their primary callsign again, or null if they may now.
  const changed = player?.primary_changed_at ?? null;
  const switchAllowedAt = changed !== null && now < changed + SWITCH_INTERVAL ? iso(changed + SWITCH_INTERVAL) : null;
  // 040 (R8): what an organiser changed on the account, until the entrant dismisses it.
  const detail = player?.notice_detail ? (JSON.parse(player.notice_detail) as { from: string; to: string }) : null;
  const notice =
    player?.notice_kind && detail ? { kind: player.notice_kind, from: detail.from, to: detail.to, reason: player.notice_reason, at: player.notice_at } : null;
  return {
    registeredAt: iso(player?.created_at),
    switchAllowedAt,
    notice,
    // 040 (research R4, R10): the registered callsign; QRZ keys on the device are kept under it.
    fingerprintCallsign: player?.fingerprint_callsign ?? null,
    aliases: aliases.results,
    aliasRequests: requests.results.map((r) => ({
      id: r.id,
      callsign: r.callsign,
      status: r.status,
      requestedAt: iso(r.requested_at),
      ...(r.decided_at !== null ? { decidedAt: iso(r.decided_at) } : {}),
      ...(r.reason !== null ? { reason: r.reason } : {}),
    })),
    entries,
    avatar,
    // 029: who sees their Year on the Air, and the years they have.
    wrapped,
    sessions: sessions.results.map((s) => ({
      current: s.id === currentSessionId,
      createdAt: iso(s.created_at),
      lastSeenAt: iso(s.last_seen_at),
      expiresAt: iso(s.expires_at),
    })),
  };
}
