/**
 * Suspending, restoring and deleting an account (038; research R2, R3). One implementation for the
 * organiser's Accounts page and `entrants suspend|restore|delete`.
 *
 * Every action's batch starts with a precondition statement that aborts the whole batch, and so
 * writes nothing, if the account isn't in the status the action starts from, or (in the site) if
 * it is an organiser. Two organisers acting at once therefore make one change, one audit row and one
 * notice, and no race can remove an organiser's account from the site. The command line keeps no
 * organiser guard (FR-017), as it can still remove the last organiser.
 */
import { codes } from '../http/errors.js';
import { auth } from '../identity.js';
import { actorPhrase, addNoticeStmt, isOrganiser, refuse, type NoticeKind } from '../organisers/role.js';
import { deletionPreview } from './accounts.js';
import { deleteAccountStmts } from './deletion.js';
import { resolveAccount } from './callsigns.js';
import { bumpPlayerContestsStmt } from '../public/versions.js';

export type PlayerStatus = 'active' | 'suspended' | 'deleted';

export interface AccountRow {
  id: number;
  callsign: string;
  status: PlayerStatus;
}

export interface Precondition {
  /** Refuse an account that is an organiser (the site). */
  refuseOrganiser: boolean;
  /** The statuses the action starts from. */
  statuses: PlayerStatus[];
}

/** D1's error when the precondition picks `json('refused')` (measured, guard-batch.test.ts). */
const PRECONDITION_FAILED = /malformed JSON/i;

export const NOTICE_MAX = 300;

/** The account whose primary or approved alias is this callsign (040), or 404. */
export async function findAccount(db: D1Database, callsign: string): Promise<AccountRow> {
  const call = callsign.trim().toUpperCase();
  const p = await resolveAccount(db, call);
  if (!p) throw codes.fail('NOT_FOUND', `No account has the callsign ${call}.`);
  return { id: p.id, callsign: p.callsign, status: p.status };
}

/** Aborts the batch it heads unless the account meets `pre` when the batch runs (research R3). */
export function preconditionStmt(db: D1Database, playerId: number, pre: Precondition): D1PreparedStatement {
  return db
    .prepare(
      `SELECT CASE
         WHEN ?2 = 1 AND EXISTS (SELECT 1 FROM organisers WHERE player_id = ?1) THEN json('refused')
         WHEN (SELECT status FROM players WHERE id = ?1) NOT IN (SELECT value FROM json_each(?3)) THEN json('refused')
       END`,
    )
    .bind(playerId, pre.refuseOrganiser ? 1 : 0, JSON.stringify(pre.statuses));
}

/** The refusal for an account's status, worded the same for every action. */
export function statusRefusal(callsign: string, status: PlayerStatus): Error {
  if (status === 'deleted') return refuse('already_deleted', `${callsign}'s account is deleted. Issue a recovery code to restore it.`);
  if (status === 'suspended') return refuse('not_active', `${callsign}'s account is suspended.`);
  return refuse('not_suspended', `${callsign}'s account isn't suspended.`);
}

/** Why `pre` doesn't hold for this account now, or null if it does. */
export async function preconditionRefusal(db: D1Database, player: AccountRow, pre: Precondition): Promise<Error | null> {
  const now = await db.prepare('SELECT status FROM players WHERE id = ?1').bind(player.id).first<{ status: PlayerStatus }>();
  if (pre.refuseOrganiser && (await isOrganiser(db, player.id)))
    return refuse('target_organiser', `${player.callsign} is an organiser. Remove the organiser role first, on the organiser page.`);
  const status = now?.status ?? 'deleted';
  return pre.statuses.includes(status) ? null : statusRefusal(player.callsign, status);
}

/**
 * Runs `stmts` behind the precondition: refused with a clear message when it already fails, and
 * all-or-nothing when the account changes between that check and the batch.
 */
export async function runGuarded(db: D1Database, player: AccountRow, stmts: D1PreparedStatement[], pre: Precondition): Promise<void> {
  const before = await preconditionRefusal(db, player, pre);
  if (before) throw before;
  try {
    await db.batch([preconditionStmt(db, player.id, pre), ...stmts]);
  } catch (e) {
    if (!(e instanceof Error) || !PRECONDITION_FAILED.test(e.message)) throw e;
    throw (await preconditionRefusal(db, player, pre)) ?? e;
  }
}

const VERB: Record<'entrant.suspend' | 'entrant.restore' | 'entrant.delete', string> = {
  'entrant.suspend': 'suspended',
  'entrant.restore': 'restored',
  'entrant.delete': 'deleted',
};

/** "G4ABC's account was suspended by M0XYZ: <reason>", cut to the notice limit. */
export function accountNoticeText(kind: keyof typeof VERB, callsign: string, actor: string, reason: string): string {
  const head = `${callsign}'s account was ${VERB[kind]} ${actorPhrase(actor)}: `;
  const room = NOTICE_MAX - head.length;
  return head + (reason.length <= room ? reason : `${reason.slice(0, Math.max(0, room - 1))}…`);
}

export function accountNoticeStmt(
  db: D1Database,
  n: { at: number; kind: Extract<NoticeKind, keyof typeof VERB>; callsign: string; actor: string; reason: string },
): D1PreparedStatement {
  return addNoticeStmt(db, { at: n.at, kind: n.kind, text: accountNoticeText(n.kind, n.callsign, n.actor, n.reason) });
}

/** Who is acting, and whether the site's guard applies (the command line passes `{ on: false }`). */
export interface Guard {
  on: boolean;
  /** The organiser acting in the site: their own account is refused. */
  viewerId?: number;
}

function refuseSelf(player: AccountRow, guard: Guard, what: string): void {
  if (guard.on && guard.viewerId === player.id) throw refuse('self', `This is your account. ${what}`);
}

export interface ActionInput {
  callsign: string;
  /** `organiser:<CALL>` from the site, `organiser:<name>` from the command line. */
  actor: string;
  reason: string;
  now: number;
  guard: Guard;
}

/**
 * Deletes an account as `deleteAccount` does (FR-007), behind the precondition, with an
 * `entrant.delete` notice in the same batch. A second delete arriving at the same moment is
 * refused `already_deleted` and writes nothing (FR-015).
 */
export async function deleteAccountAsOrganiser(db: D1Database, input: ActionInput): Promise<{ callsign: string; rescored: string[]; text: string }> {
  const player = await findAccount(db, input.callsign);
  refuseSelf(player, input.guard, 'Delete it from your account page.');
  const { rescored } = await deletionPreview(db, player.id);
  const text = accountNoticeText('entrant.delete', player.callsign, input.actor, input.reason);
  await runGuarded(
    db,
    player,
    [
      ...deleteAccountStmts(db, { playerId: player.id, callsign: player.callsign, actor: input.actor, reason: input.reason, now: input.now }),
      addNoticeStmt(db, { at: input.now, kind: 'entrant.delete', text }),
    ],
    { refuseOrganiser: input.guard.on, statuses: ['active', 'suspended'] },
  );
  return { callsign: player.callsign, rescored: rescored.map((c) => c.id), text };
}

const auditStmt = (db: D1Database, at: number, actor: string, action: string, target: string, reason: string) =>
  db.prepare('INSERT INTO audit_log (at, actor, action, target, reason) VALUES (?1, ?2, ?3, ?4, ?5)').bind(at, actor, action, target, reason);

/**
 * Suspends an active account (as `entrants suspend` always has): every session ends at once, and
 * sign-in, recovery and uploads are refused until it is restored; standings are unchanged. The
 * public contest pages are refreshed so the member's photo stops showing (027).
 */
export async function suspendAccount(db: D1Database, input: ActionInput): Promise<{ callsign: string; text: string }> {
  const player = await findAccount(db, input.callsign);
  refuseSelf(player, input.guard, "You can't suspend it here.");
  const text = accountNoticeText('entrant.suspend', player.callsign, input.actor, input.reason);
  await runGuarded(
    db,
    player,
    [
      db.prepare("UPDATE players SET status = 'suspended', updated_at = ?2 WHERE id = ?1").bind(player.id, input.now),
      auth.revokeAllSessionsStatement(db, player.id, input.now),
      bumpPlayerContestsStmt(db, player.id, input.now),
      auditStmt(db, input.now, input.actor, 'entrant.suspend', player.callsign, input.reason),
      addNoticeStmt(db, { at: input.now, kind: 'entrant.suspend', text }),
    ],
    { refuseOrganiser: input.guard.on, statuses: ['active'] },
  );
  return { callsign: player.callsign, text };
}

/**
 * Restores a suspended account; the member signs in again with their existing key. A suspended
 * organiser may be restored in the site too: that can only give an organiser back (data-model.md).
 */
export async function restoreAccount(db: D1Database, input: ActionInput): Promise<{ callsign: string; text: string }> {
  const player = await findAccount(db, input.callsign);
  refuseSelf(player, input.guard, "You can't restore it here.");
  const text = accountNoticeText('entrant.restore', player.callsign, input.actor, input.reason);
  await runGuarded(
    db,
    player,
    [
      db.prepare("UPDATE players SET status = 'active', updated_at = ?2 WHERE id = ?1").bind(player.id, input.now),
      bumpPlayerContestsStmt(db, player.id, input.now),
      auditStmt(db, input.now, input.actor, 'entrant.restore', player.callsign, input.reason),
      addNoticeStmt(db, { at: input.now, kind: 'entrant.restore', text }),
    ],
    { refuseOrganiser: false, statuses: ['suspended'] },
  );
  return { callsign: player.callsign, text };
}
