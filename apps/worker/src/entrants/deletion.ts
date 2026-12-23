/**
 * Account deletion (004 US7, FR-030, research R6). Credentials, sessions and waiting alias requests
 * go; approved aliases are revoked; entries in contests that aren't final are withdrawn, and 005 is
 * asked to remove the entrant's contacts and rebuild. Final standings stay (constitution V). The
 * callsign stays reserved (status `deleted`); only the organiser's `recovery issue` restores it.
 */
import { bumpPlayerContestsStmt } from '../public/versions.js';

export interface DeletionInput {
  playerId: number;
  callsign: string;
  actor: string;
  reason: string;
  now: number;
}

export async function deleteAccount(db: D1Database, input: DeletionInput): Promise<void> {
  await db.batch(deleteAccountStmts(db, input));
}

/**
 * The statements of one deletion, in order (038: the organiser's delete adds a precondition and a
 * notice around them, in the same batch). What goes here is listed for the organiser in the delete
 * dialog (apps/web/src/organiser/Account.tsx, `DELETION_REMOVES`): keep the two in step.
 */
export function deleteAccountStmts(db: D1Database, input: DeletionInput): D1PreparedStatement[] {
  const { playerId, now } = input;
  return [
    bumpPlayerContestsStmt(db, playerId, now),
    db
      .prepare(
        `INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at)
         SELECT e.contest_id, 'entrant', json_object('player', CAST(?1 AS INTEGER), 'cause', 'deletion'), ?2 FROM entries e JOIN contests c ON c.id = e.contest_id
          WHERE e.player_id = ?1 AND c.status IN ('open', 'closed', 'judging')`,
      )
      .bind(playerId, now),
    db
      .prepare(
        `UPDATE entries SET status = 'withdrawn', withdrawn_at = ?2, withdrawn_by = 'deletion', updated_at = ?2
          WHERE player_id = ?1 AND status <> 'withdrawn' AND contest_id IN (SELECT id FROM contests WHERE status <> 'final')`,
      )
      .bind(playerId, now),
    db.prepare('DELETE FROM sessions WHERE player_id = ?1').bind(playerId),
    // 011: the players row is kept, so its Bingo cards are deleted here (no cascade would fire).
    db.prepare('DELETE FROM bingo_cards WHERE player_id = ?1').bind(playerId),
    db.prepare('DELETE FROM credentials WHERE player_id = ?1').bind(playerId),
    // 027: the entrant's photos and any notice about them (the players row stays, so no cascade fires).
    db.prepare('DELETE FROM avatars WHERE player_id = ?1').bind(playerId),
    db.prepare('DELETE FROM avatar_notices WHERE player_id = ?1').bind(playerId),
    // 030: the member's activity summary (the players row stays, so no cascade fires).
    db.prepare('DELETE FROM member_activity WHERE player_id = ?1').bind(playerId),
    // 032: linked QRZ logbooks, kept keys included, and the records they brought (US2-6).
    db.prepare('DELETE FROM qrz_records WHERE player_id = ?1').bind(playerId),
    db.prepare('DELETE FROM qrz_links WHERE player_id = ?1').bind(playerId),
    db
      .prepare("UPDATE alias_requests SET status = 'withdrawn', decided_at = ?2, decided_by = 'deletion' WHERE player_id = ?1 AND status = 'requested'")
      .bind(playerId, now),
    db
      .prepare("UPDATE alias_requests SET status = 'revoked', decided_at = ?2, decided_by = 'deletion' WHERE player_id = ?1 AND status = 'approved'")
      .bind(playerId, now),
    db.prepare("UPDATE player_aliases SET status = 'revoked' WHERE player_id = ?1 AND status = 'approved'").bind(playerId),
    // 024: an organiser loses the role, and its stored email, with the account (constitution VII).
    db.prepare('DELETE FROM organisers WHERE player_id = ?1').bind(playerId),
    db.prepare("UPDATE players SET status = 'deleted', updated_at = ?2 WHERE id = ?1").bind(playerId, now),
    db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(now, input.actor, 'entrant.delete', input.callsign, input.reason),
  ];
}
