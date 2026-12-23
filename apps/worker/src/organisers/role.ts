/**
 * The organiser role (024 US4; FR-001–FR-006; data-model.md). One implementation for the site and
 * `npm run admin -- organisers`: a registered, active entrant with a row in `organisers` is an
 * organiser. Every grant and removal is audited and noticed to every organiser; the site can't
 * remove the last organiser, the command line can (`force`, recovery from a compromised key).
 * Removing the role deletes the stored email with the row (constitution VII).
 */
import { codes } from '../http/errors.js';

export type OrganiserRefusal =
  | 'not_registered'
  | 'already_organiser'
  | 'not_organiser'
  | 'last_organiser'
  | 'not_waiting'
  | 'invalid'
  // 038: account actions on the organiser's Accounts page.
  | 'self'
  | 'target_organiser'
  | 'not_active'
  | 'not_suspended'
  | 'already_deleted';

/** A refusal with the command line's wording (`details.reason` names the case). */
export function refuse(reason: OrganiserRefusal, message: string): Error {
  return codes.fail('ORGANISER_REFUSED', message, { reason });
}

/** The actor name forms the services expect (research R2): some add `organiser:` themselves. */
export function organiserActor(callsign: string): { name: string; prefixed: string } {
  return { name: callsign, prefixed: `organiser:${callsign}` };
}

const prefixed = (actor: string) => (actor.startsWith('organiser:') ? actor : `organiser:${actor}`);

/**
 * How a notice names who acted: "by M0XYZ", or "from the command line" for the command line's
 * default actor (the bare word "organiser", scripts/admin).
 */
export function actorPhrase(actor: string): string {
  const by = prefixed(actor).slice('organiser:'.length);
  return by === 'organiser' ? 'from the command line' : `by ${by}`;
}

export async function isOrganiser(db: D1Database, playerId: number): Promise<boolean> {
  return !!(await db.prepare('SELECT 1 AS x FROM organisers WHERE player_id = ?1').bind(playerId).first());
}

export interface OrganiserRow {
  playerId: number;
  callsign: string;
  grantedAt: number;
  grantedBy: string;
  email: string | null;
  emailStatus: 'ok' | 'unverified' | 'failed' | null;
}

export async function listOrganisers(db: D1Database): Promise<OrganiserRow[]> {
  const r = await db
    .prepare(
      `SELECT o.player_id, p.callsign, o.granted_at, o.granted_by, o.email, o.email_status
         FROM organisers o JOIN players p ON p.id = o.player_id ORDER BY p.callsign`,
    )
    .all<{ player_id: number; callsign: string; granted_at: number; granted_by: string; email: string | null; email_status: OrganiserRow['emailStatus'] }>();
  return r.results.map((x) => ({
    playerId: x.player_id,
    callsign: x.callsign,
    grantedAt: x.granted_at,
    grantedBy: x.granted_by,
    email: x.email,
    emailStatus: x.email_status,
  }));
}

export type NoticeKind =
  | 'organiser.grant'
  | 'organiser.remove'
  | 'email.failed'
  | 'digest.failed'
  | 'newsletter.failed'
  // 038 (migration 0024).
  | 'entrant.suspend'
  | 'entrant.restore'
  | 'entrant.delete';

export function addNoticeStmt(
  db: D1Database,
  n: { at: number; kind: NoticeKind; text: string },
): D1PreparedStatement {
  return db.prepare('INSERT INTO organiser_notices (at, kind, text) VALUES (?1, ?2, ?3)').bind(n.at, n.kind, n.text.slice(0, 300));
}

export const NOTICE_DAYS = 60;

export async function notices(db: D1Database, now: number): Promise<{ at: number; kind: string; text: string }[]> {
  const r = await db
    .prepare('SELECT at, kind, text FROM organiser_notices WHERE at >= ?1 ORDER BY at DESC, id DESC LIMIT 50')
    .bind(now - NOTICE_DAYS * 86_400)
    .all<{ at: number; kind: string; text: string }>();
  return r.results;
}

const audit = (db: D1Database, at: number, actor: string, action: string, target: string, reason: string, detail: unknown) =>
  db
    .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(at, actor, action, target, reason, JSON.stringify(detail));

async function playerOf(db: D1Database, callsign: string) {
  return db
    .prepare('SELECT id, callsign, status FROM players WHERE callsign = ?1')
    .bind(callsign.trim().toUpperCase())
    .first<{ id: number; callsign: string; status: string }>();
}

/** Grants the role. `actor` is the organiser's name or callsign (prefixed here, as the entrants services do). */
export async function addOrganiser(
  db: D1Database,
  input: { callsign: string; actor: string; reason: string; now: number },
): Promise<{ callsign: string; text: string }> {
  const p = await playerOf(db, input.callsign);
  if (!p || p.status !== 'active')
    throw refuse('not_registered', `${input.callsign.trim().toUpperCase()} isn't a registered, active entrant. They register on the site first.`);
  if (await isOrganiser(db, p.id)) throw refuse('already_organiser', `${p.callsign} is already an organiser.`);
  const actor = prefixed(input.actor);
  const text = `${p.callsign} was made an organiser ${actorPhrase(actor)}.`;
  await db.batch([
    db.prepare('INSERT INTO organisers (player_id, granted_at, granted_by) VALUES (?1, ?2, ?3)').bind(p.id, input.now, actor),
    audit(db, input.now, actor, 'organiser.grant', p.callsign, input.reason, {}),
    addNoticeStmt(db, { at: input.now, kind: 'organiser.grant', text }),
  ]);
  return { callsign: p.callsign, text };
}

/** Removes the role (and the stored email). The last organiser can go only with `force` (the command line). */
export async function removeOrganiser(
  db: D1Database,
  input: { callsign: string; actor: string; reason: string; now: number; force?: boolean },
): Promise<{ callsign: string; text: string }> {
  const call = input.callsign.trim().toUpperCase();
  const p = await playerOf(db, call);
  if (!p || !(await isOrganiser(db, p.id))) throw refuse('not_organiser', `${call} isn't an organiser.`);
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM organisers').first<{ n: number }>())!.n;
  if (n <= 1 && !input.force)
    throw refuse(
      'last_organiser',
      `${p.callsign} is the only organiser, so the role can't be removed here. Make another organiser first, or use npm run admin -- organisers remove ${p.callsign} --force.`,
    );
  const actor = prefixed(input.actor);
  const by = actor.slice('organiser:'.length);
  const text = by === p.callsign ? `${p.callsign} stepped down as an organiser.` : `${p.callsign} is no longer an organiser (removed by ${by}).`;
  await db.batch([
    db.prepare('DELETE FROM organisers WHERE player_id = ?1').bind(p.id),
    audit(db, input.now, actor, 'organiser.remove', p.callsign, input.reason, { self: by === p.callsign }),
    addNoticeStmt(db, { at: input.now, kind: 'organiser.remove', text }),
  ]);
  return { callsign: p.callsign, text };
}

/** `m…@example.org`: another organiser's address, shown masked (research R8). */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return at <= 0 ? '…' : `${email[0]}…${email.slice(at)}`;
}
