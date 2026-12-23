/**
 * An organiser issues a recovery code (004 FR-028; 024 moved it here from the entrants CLI so the
 * site's organiser page and `recovery issue` share one implementation). A deleted account is
 * restored first; a suspended one must be restored by an organiser beforehand. Any earlier unused
 * code is cancelled and every session ends (the kit's statements).
 */
import { accountNoticeStmt } from './moderation.js';
import { auth } from '../identity.js';
import { refuse } from '../organisers/role.js';

export interface IssuedRecovery {
  callsign: string;
  code: string;
  expiresAt: number;
  restored: boolean;
}

/** `actor` is the organiser's name or callsign; audit rows record `organiser:<actor>`. */
export async function issueRecovery(db: D1Database, input: { callsign: string; actor: string; reason: string; now: number }): Promise<IssuedRecovery> {
  const call = input.callsign.trim().toUpperCase();
  const p = await db
    .prepare('SELECT id, callsign, status FROM players WHERE callsign = ?1')
    .bind(call)
    .first<{ id: number; callsign: string; status: string }>();
  if (!p) throw refuse('not_registered', `No entrant ${call} is registered.`);
  if (p.status === 'suspended') throw refuse('invalid', `${call} is suspended. Restore the account first: entrants restore ${call} --reason "<why>"`);
  const actor = input.actor.startsWith('organiser:') ? input.actor : `organiser:${input.actor}`;
  const audit = (action: string, detail?: unknown) =>
    db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(input.now, actor, action, call, input.reason, detail === undefined ? null : JSON.stringify(detail));
  const issued = await auth.recoveryCodeStatements(db, p.id, input.now);
  const restored = p.status === 'deleted';
  await db.batch([
    ...(restored
      ? [
          db.prepare("UPDATE players SET status = 'active', updated_at = ?2 WHERE id = ?1").bind(p.id, input.now),
          audit('entrant.restore'),
          // 038: organisers see a deleted account coming back, as they see it go.
          accountNoticeStmt(db, { at: input.now, kind: 'entrant.restore', callsign: call, actor, reason: input.reason }),
        ]
      : []),
    ...issued.statements,
    audit('recovery.issue', { expiresAt: issued.expiresAt }),
  ]);
  return { callsign: call, code: issued.display, expiresAt: issued.expiresAt, restored };
}
