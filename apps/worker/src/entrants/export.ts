/**
 * "Download my data" (004 FR-029): everything the site holds about the entrant, and nothing about
 * anyone else. No verifiers, tokens, session ids or client-address hashes (FR-032).
 */
import { isoUtc } from '@sdarc/radio-kit/ham';
import { accountView } from './account.js';
import { heldAuditMatch } from './callsigns.js';

function dataUri(type: string, bytes: ArrayBuffer): string {
  const u = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(s)}`;
}

export async function exportFor(db: D1Database, playerId: number, now: number) {
  const p = await db.prepare('SELECT callsign, status FROM players WHERE id = ?1').bind(playerId).first<{ callsign: string; status: string }>();
  if (!p) return null;
  const view = await accountView(db, playerId, null, now);
  const history = await db
    .prepare('SELECT contest_id, declaration, old_value, new_value, at, actor FROM declaration_changes WHERE player_id = ?1 ORDER BY at, id')
    .bind(playerId)
    .all<{ contest_id: string; declaration: string; old_value: string | null; new_value: string; at: number; actor: string }>();
  const activity = await db
    // 040: rows under any callsign the account has held, entry targets included (research R9).
    .prepare(`SELECT a.at, a.action FROM audit_log a WHERE a.actor = ?2 OR ${heldAuditMatch('?1', { entryTargets: true })} ORDER BY a.at, a.id`)
    .bind(playerId, `entrant:${playerId}`)
    .all<{ at: number; action: string }>();
  // 024: an organiser's role and the email address they gave (FR-018).
  const organiser = await db
    .prepare('SELECT granted_at, email FROM organisers WHERE player_id = ?1')
    .bind(playerId)
    .first<{ granted_at: number; email: string | null }>();
  // 027: the entrant's photos, approved and waiting, as they were saved (the data download, 004 FR-029).
  const photos = (
    await db
      .prepare('SELECT state, type, large, small, submitted_at, approved_at FROM avatars WHERE player_id = ?1')
      .bind(playerId)
      .all<{ state: 'approved' | 'waiting'; type: string; large: ArrayBuffer; small: ArrayBuffer; submitted_at: number; approved_at: number | null }>()
  ).results;
  const photo = (state: 'approved' | 'waiting') => {
    const r = photos.find((x) => x.state === state);
    return r
      ? {
          sentAt: isoUtc(r.submitted_at),
          ...(r.approved_at !== null ? { approvedAt: isoUtc(r.approved_at) } : {}),
          large: dataUri(r.type, r.large),
          small: dataUri(r.type, r.small),
        }
      : null;
  };
  // 032: linked QRZ logbooks: where each key is kept and its last four characters, never the key,
  // its sealed form or its hash.
  const qrz = (
    await db
      .prepare('SELECT callsign, storage, key_tail, created_at, last_pull_at, last_outcome, last_added FROM qrz_links WHERE player_id = ?1 ORDER BY id')
      .bind(playerId)
      .all<{
        callsign: string;
        storage: string;
        key_tail: string | null;
        created_at: number;
        last_pull_at: number | null;
        last_outcome: string | null;
        last_added: number;
      }>()
  ).results;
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
    avatar: { approved: photo('approved'), waiting: photo('waiting') },
    activity: activity.results.map((a) => ({ at: isoUtc(a.at), action: a.action })),
    qrzLogbooks: qrz.map((q) => ({
      callsign: q.callsign,
      keptOn: q.storage,
      keyEndsWith: q.key_tail,
      linkedAt: isoUtc(q.created_at),
      lastPullAt: q.last_pull_at === null ? null : isoUtc(q.last_pull_at),
      lastOutcome: q.last_outcome,
      lastAdded: q.last_added,
    })),
  };
}
