/** The account page's data (004 FR-029): the entrant's own rows only. */
import { isoUtc } from '@sdarc/radio-kit/ham';
import { myWrapped } from '../wrapped/choice.js';
import { entrySummaries } from '../entries/store.js';
import { avatarState } from '../avatars/store.js';
import { stateJson } from '../http/routes/avatars.js';

const iso = (t: number | null | undefined) => (t === null || t === undefined ? null : isoUtc(t));

export async function accountView(db: D1Database, playerId: number, currentSessionId: number | null, now: number) {
  const [player, aliases, requests, sessions, entries, wrapped] = await Promise.all([
    db.prepare('SELECT created_at FROM players WHERE id = ?1').bind(playerId).first<{ created_at: number }>(),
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
  return {
    registeredAt: iso(player?.created_at),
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
