/**
 * 027 (data-model.md; research R7, R8, R13): avatar photos' writes. Each change is one D1 batch in
 * which every statement is guarded on the same row, so a decision on a photo that was meanwhile
 * replaced, withdrawn or decided changes nothing. Audit rows are written in the same batch, from the
 * row itself (its id, type, sizes and hash; never the picture). Approving and removing a photo bump
 * the public version of every contest the entrant is in, so cached pages pick up the change.
 */
import type { AuditAction } from '../refdata/audit.js';
import { codes } from '../http/errors.js';
import { bumpPlayerContestsStmt } from '../public/versions.js';
import type { CheckedAvatar } from './check.js';

const decided = () => codes.fail('AVATAR_DECIDED', 'That photo was already decided, withdrawn or replaced. Reload to see the latest.');

/** An audit row for the avatar row(s) the `where` clause picks (`a` is avatars, `p` players). */
function auditFrom(
  db: D1Database,
  action: AuditAction,
  at: number,
  actor: string,
  reason: string | null,
  where: string,
  ...binds: unknown[]
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit_log (at, actor, action, target, reason, detail_json)
       SELECT ?1, ?2, ?3, p.callsign, ?4,
              json_object('id', a.id, 'type', a.type, 'bytes', json_object('large', length(a.large), 'small', length(a.small)), 'sha256', a.sha256)
         FROM avatars a JOIN players p ON p.id = a.player_id WHERE ${where}`,
    )
    .bind(at, actor, action, reason, ...binds);
}

export interface AvatarState {
  approved: number | null;
  waiting: { id: number; submittedAt: number } | null;
  notice: { kind: 'rejected' | 'removed'; reason: string; at: number } | null;
}

export async function avatarState(db: D1Database, playerId: number): Promise<AvatarState> {
  const [rows, notice] = await db.batch([
    db.prepare('SELECT id, state, submitted_at FROM avatars WHERE player_id = ?1').bind(playerId),
    db.prepare('SELECT kind, reason, at FROM avatar_notices WHERE player_id = ?1').bind(playerId),
  ]);
  const list = (rows!.results ?? []) as { id: number; state: string; submitted_at: number }[];
  const approved = list.find((r) => r.state === 'approved');
  const waiting = list.find((r) => r.state === 'waiting');
  const n = (notice!.results?.[0] ?? null) as AvatarState['notice'];
  return { approved: approved?.id ?? null, waiting: waiting ? { id: waiting.id, submittedAt: waiting.submitted_at } : null, notice: n };
}

/** Saves a photo to wait for approval, replacing any waiting one (FR-016a); clears any notice. */
export async function saveAvatar(db: D1Database, a: { playerId: number; checked: CheckedAvatar; now: number }): Promise<{ id: number; submittedAt: number }> {
  const { playerId, checked, now } = a;
  await db.batch([
    db.prepare("DELETE FROM avatars WHERE player_id = ?1 AND state = 'waiting'").bind(playerId),
    db
      .prepare("INSERT INTO avatars (player_id, state, type, large, small, sha256, submitted_at) VALUES (?1, 'waiting', ?2, ?3, ?4, ?5, ?6)")
      .bind(playerId, checked.type, checked.large, checked.small, checked.sha256, now),
    db.prepare('DELETE FROM avatar_notices WHERE player_id = ?1').bind(playerId),
    auditFrom(db, 'avatar.submit', now, `entrant:${playerId}`, null, "a.player_id = ?5 AND a.state = 'waiting'", playerId),
  ]);
  const row = await db.prepare("SELECT id FROM avatars WHERE player_id = ?1 AND state = 'waiting'").bind(playerId).first<{ id: number }>();
  return { id: row!.id, submittedAt: now };
}

/** The entrant withdraws their waiting photo. */
export async function withdrawAvatar(db: D1Database, a: { playerId: number; now: number }): Promise<void> {
  const r = await db.batch([
    auditFrom(db, 'avatar.withdraw', a.now, `entrant:${a.playerId}`, null, "a.player_id = ?5 AND a.state = 'waiting'", a.playerId),
    db.prepare("DELETE FROM avatars WHERE player_id = ?1 AND state = 'waiting'").bind(a.playerId),
  ]);
  if (!r[1]!.meta.changes) throw codes.fail('NOT_FOUND', 'You have no photo waiting.');
}

/**
 * Removes an approved photo: by the entrant themselves, or by an organiser with a reason, which
 * the entrant then sees (FR-016c, FR-016d).
 */
export async function removeAvatar(db: D1Database, a: { playerId: number; now: number; actor: string; organiserReason?: string }): Promise<void> {
  const reason = a.organiserReason ?? null;
  const r = await db.batch([
    auditFrom(db, 'avatar.remove', a.now, a.actor, reason, "a.player_id = ?5 AND a.state = 'approved'", a.playerId),
    ...(reason
      ? [
          db
            .prepare(
              `INSERT INTO avatar_notices (player_id, kind, reason, at) SELECT ?1, 'removed', ?2, ?3
                WHERE EXISTS (SELECT 1 FROM avatars WHERE player_id = ?1 AND state = 'approved')
               ON CONFLICT (player_id) DO UPDATE SET kind = 'removed', reason = excluded.reason, at = excluded.at`,
            )
            .bind(a.playerId, reason, a.now),
        ]
      : []),
    bumpPlayerContestsStmt(db, a.playerId, a.now),
    db.prepare("DELETE FROM avatars WHERE player_id = ?1 AND state = 'approved'").bind(a.playerId),
  ]);
  if (!r[r.length - 1]!.meta.changes) throw codes.fail('NOT_FOUND', reason ? 'That entrant has no approved photo.' : 'You have no photo to remove.');
}

/** The waiting photo with this id and its entrant, or null. */
async function waitingRow(db: D1Database, id: number): Promise<{ playerId: number; callsign: string } | null> {
  return db
    .prepare("SELECT a.player_id AS playerId, p.callsign FROM avatars a JOIN players p ON p.id = a.player_id WHERE a.id = ?1 AND a.state = 'waiting'")
    .bind(id)
    .first<{ playerId: number; callsign: string }>();
}

/**
 * An organiser approves a waiting photo: it becomes the entrant's photo under a new id (its public
 * version), replacing any earlier approved one, and the waiting row goes. Guarded on the id still
 * waiting (research R8).
 */
export async function approveAvatar(
  db: D1Database,
  a: { id: number; actor: string; reason: string | null; now: number },
): Promise<{ callsign: string; version: number }> {
  const w = await waitingRow(db, a.id);
  if (!w) throw decided();
  const still = "EXISTS (SELECT 1 FROM avatars WHERE id = ?1 AND state = 'waiting')";
  const r = await db.batch([
    auditFrom(db, 'avatar.approve', a.now, a.actor, a.reason, "a.id = ?5 AND a.state = 'waiting'", a.id),
    db.prepare(`DELETE FROM avatars WHERE player_id = ?2 AND state = 'approved' AND ${still}`).bind(a.id, w.playerId),
    db
      .prepare(
        `INSERT INTO avatars (player_id, state, type, large, small, sha256, submitted_at, approved_at, approved_by)
         SELECT player_id, 'approved', type, large, small, sha256, submitted_at, ?2, ?3 FROM avatars WHERE id = ?1 AND state = 'waiting'`,
      )
      .bind(a.id, a.now, a.actor),
    db.prepare(`DELETE FROM avatar_notices WHERE player_id = ?2 AND ${still}`).bind(a.id, w.playerId),
    // The contests' public caches, only while the photo is still waiting (a refusal changes nothing).
    db
      .prepare(
        `INSERT INTO contest_versions (contest_id, scores_version, updated_at) SELECT contest_id, 1, ?3 FROM entries WHERE player_id = ?2 AND ${still}
         ON CONFLICT (contest_id) DO UPDATE SET scores_version = scores_version + 1, updated_at = excluded.updated_at`,
      )
      .bind(a.id, w.playerId, a.now),
    db.prepare("DELETE FROM avatars WHERE id = ?1 AND state = 'waiting'").bind(a.id),
  ]);
  if (!r[r.length - 1]!.meta.changes) throw decided();
  const v = await db.prepare("SELECT id FROM avatars WHERE player_id = ?1 AND state = 'approved'").bind(w.playerId).first<{ id: number }>();
  return { callsign: w.callsign, version: v!.id };
}

/** An organiser rejects a waiting photo with a reason the entrant sees; the photo is deleted. */
export async function rejectAvatar(db: D1Database, a: { id: number; actor: string; reason: string; now: number }): Promise<{ callsign: string }> {
  const w = await waitingRow(db, a.id);
  if (!w) throw decided();
  const r = await db.batch([
    auditFrom(db, 'avatar.reject', a.now, a.actor, a.reason, "a.id = ?5 AND a.state = 'waiting'", a.id),
    db
      .prepare(
        `INSERT INTO avatar_notices (player_id, kind, reason, at) SELECT player_id, 'rejected', ?2, ?3 FROM avatars WHERE id = ?1 AND state = 'waiting'
         ON CONFLICT (player_id) DO UPDATE SET kind = 'rejected', reason = excluded.reason, at = excluded.at`,
      )
      .bind(a.id, a.reason, a.now),
    db.prepare("DELETE FROM avatars WHERE id = ?1 AND state = 'waiting'").bind(a.id),
  ]);
  if (!r[r.length - 1]!.meta.changes) throw decided();
  return { callsign: w.callsign };
}

/** The entrant dismisses a rejection or removal notice. */
export function dismissNoticeStmt(db: D1Database, playerId: number): D1PreparedStatement {
  return db.prepare('DELETE FROM avatar_notices WHERE player_id = ?1').bind(playerId);
}
