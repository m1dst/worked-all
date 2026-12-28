/**
 * Account deletion (004 US7, FR-030, research R6). Credentials, sessions and waiting alias requests
 * go; approved aliases are revoked; entries in contests that aren't final are withdrawn, and 005 is
 * asked to remove the entrant's contacts, whatever they entered, and rebuild. Final standings stay (constitution V). The
 * callsign stays reserved (status `deleted`); only the organiser's `recovery issue` restores it.
 */
import { refuse } from '../organisers/role.js';
import { bumpPlayerContestsStmt } from '../public/versions.js';

/**
 * The contest id of a deletion's own request, which belongs to no contest: the contacts go even when
 * every contest entered is final or none was entered, and no contest's rebuild can close it unrun.
 */
export const NO_CONTEST = '*';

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

/** D1's error when the guard below picks `json('refused')` (as moderation.ts measures it). */
const GUARD_FAILED = /malformed JSON/i;

const lastOrganiserRefusal = () =>
  refuse(
    'last_organiser',
    `You're the only organiser, so your account can't be deleted. Make another organiser first, on the organiser page, then delete your account.`,
  );

/**
 * The entrant's own delete (`POST /me/delete`): as `deleteAccount`, but refused while they are the
 * only organiser, so the site is never left with none (038 research R11). The guard heads the batch,
 * so two organisers deleting themselves at the same moment can't both succeed. The command line's
 * `entrants delete` keeps using `deleteAccount` and is not guarded.
 */
export async function deleteOwnAccount(db: D1Database, input: DeletionInput): Promise<void> {
  const lastOrganiser = `SELECT EXISTS (SELECT 1 FROM organisers WHERE player_id = ?1) AND (SELECT COUNT(*) FROM organisers) <= 1 AS last`;
  const before = await db.prepare(lastOrganiser).bind(input.playerId).first<{ last: number }>();
  if (before?.last) throw lastOrganiserRefusal();
  try {
    await db.batch([db.prepare(`SELECT CASE WHEN (${lastOrganiser}) THEN json('refused') END`).bind(input.playerId), ...deleteAccountStmts(db, input)]);
  } catch (e) {
    if (e instanceof Error && GUARD_FAILED.test(e.message)) throw lastOrganiserRefusal();
    throw e;
  }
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
        `INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at)
         VALUES (?3, 'entrant', json_object('player', CAST(?1 AS INTEGER), 'cause', 'deletion'), ?2)`,
      )
      .bind(playerId, now, NO_CONTEST),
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
    // 029, 040: their Year on the Air figures (which name stations worked) and any account notice.
    db.prepare('DELETE FROM wrapped_members WHERE player_id = ?1').bind(playerId),
    db.prepare('DELETE FROM account_notices WHERE player_id = ?1').bind(playerId),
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
