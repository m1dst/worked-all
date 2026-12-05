/**
 * "Download my data" (004 FR-029): everything the site holds about the entrant, and nothing about
 * anyone else. No verifiers, tokens, session ids or client-address hashes (FR-032).
 */
import { isoUtc } from '@sdarc/radio-kit/ham';
import { accountView } from './account.js';

export async function exportFor(db: D1Database, playerId: number, now: number) {
  const p = await db.prepare('SELECT callsign, status FROM players WHERE id = ?1').bind(playerId).first<{ callsign: string; status: string }>();
  if (!p) return null;
  const view = await accountView(db, playerId, null, now);
  const history = await db
    .prepare('SELECT contest_id, declaration, old_value, new_value, at, actor FROM declaration_changes WHERE player_id = ?1 ORDER BY at, id')
    .bind(playerId)
    .all<{ contest_id: string; declaration: string; old_value: string | null; new_value: string; at: number; actor: string }>();
  const activity = await db
    .prepare('SELECT at, action FROM audit_log WHERE actor = ?1 OR target = ?2 OR target LIKE ?3 ORDER BY at, id')
    .bind(`entrant:${playerId}`, p.callsign, `%:${p.callsign}`)
    .all<{ at: number; action: string }>();
  // 024: an organiser's role and the email address they gave (FR-018).
  const organiser = await db
    .prepare('SELECT granted_at, email FROM organisers WHERE player_id = ?1')
    .bind(playerId)
    .first<{ granted_at: number; email: string | null }>();
  return {
    exportedAt: isoUtc(now),
    site: 'Worked All',
    callsign: p.callsign,
    status: p.status,
    registeredAt: view.registeredAt,
    aliases: view.aliases,
    aliasRequests: view.aliasRequests,
    entries: view.entries.map((e) => ({
      ...e,
      declarationHistory: history.results
        .filter((h) => h.contest_id === e.contestId)
        .map((h) => ({
          at: isoUtc(h.at),
          choice: h.declaration,
          from: h.old_value,
          to: h.new_value,
          by: h.actor.startsWith('organiser') ? 'organiser' : 'you',
        })),
    })),
    sessions: view.sessions.map((s) => ({ createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, expiresAt: s.expiresAt })),
    organiser: organiser ? { since: isoUtc(organiser.granted_at), email: organiser.email } : null,
    activity: activity.results.map((a) => ({ at: isoUtc(a.at), action: a.action })),
  };
}
