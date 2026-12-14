/**
 * Aliases (004 US5, FR-012–FR-014): an entrant's other callsigns. Entrants request; only the
 * organiser approves, rejects or revokes, with a reason. An approved alias is unique across
 * registered callsigns and approved aliases; revoking one frees it. Approval and revocation ask
 * 005 to re-score the entrant's open entries.
 */
import { codes } from '../http/errors.js';
import { playerRescoreStmt } from '../entries/service.js';
import { validateEntrantCallsign } from './registration.js';

export const MAX_OPEN_REQUESTS = 5;

function audit(db: D1Database, at: number, actor: string, action: string, target: string, reason: string | null, detail?: unknown): D1PreparedStatement {
  return db
    .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(at, actor, action, target, reason, detail === undefined ? null : JSON.stringify(detail));
}

/** Who already holds `callsign`: a registered entrant (any status) or an approved alias. */
export async function holderOf(db: D1Database, callsign: string): Promise<{ kind: 'registered' | 'alias'; holder: string; playerId: number } | null> {
  const p = await db.prepare('SELECT id, callsign FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number; callsign: string }>();
  if (p) return { kind: 'registered', holder: p.callsign, playerId: p.id };
  const a = await db
    .prepare("SELECT p.id, p.callsign FROM player_aliases a JOIN players p ON p.id = a.player_id WHERE a.callsign = ?1 AND a.status = 'approved'")
    .bind(callsign)
    .first<{ id: number; callsign: string }>();
  return a ? { kind: 'alias', holder: a.callsign, playerId: a.id } : null;
}

function parse(callsign: string): string {
  const v = validateEntrantCallsign(callsign);
  if (!v.ok) throw codes.fail('VALIDATION_FAILED', v.message, { field: 'callsign', ...v.details });
  return v.callsign;
}

export interface AliasRequestView {
  id: number;
  callsign: string;
  status: string;
  requestedAt: number;
}

export async function requestAlias(db: D1Database, input: { playerId: number; callsign: string; now: number }): Promise<AliasRequestView> {
  const call = parse(input.callsign);
  const held = await holderOf(db, call);
  if (held) {
    const mine = held.playerId === input.playerId;
    throw codes.fail('ALIAS_UNAVAILABLE', mine ? `${call} is already yours.` : `${call} is already in use. Ask the organiser if it should be yours.`, {
      field: 'callsign',
    });
  }
  const open = await db
    .prepare("SELECT id, callsign, status, requested_at FROM alias_requests WHERE player_id = ?1 AND status = 'requested'")
    .bind(input.playerId)
    .all<{ id: number; callsign: string; status: string; requested_at: number }>();
  const same = open.results.find((r) => r.callsign === call);
  if (same) return { id: same.id, callsign: same.callsign, status: same.status, requestedAt: same.requested_at };
  if (open.results.length >= MAX_OPEN_REQUESTS)
    throw codes.fail('ALIAS_LIMIT', `You can have at most ${MAX_OPEN_REQUESTS} requests waiting for the organiser.`);
  const [ins] = await db.batch([
    db
      .prepare("INSERT INTO alias_requests (player_id, callsign, status, requested_at) VALUES (?1, ?2, 'requested', ?3) RETURNING id")
      .bind(input.playerId, call, input.now),
    audit(db, input.now, `entrant:${input.playerId}`, 'alias.request', call, null),
  ]);
  const id = (ins!.results as { id: number }[])[0]!.id;
  return { id, callsign: call, status: 'requested', requestedAt: input.now };
}

export async function withdrawAliasRequest(db: D1Database, input: { playerId: number; id: number; now: number }): Promise<void> {
  const r = await db
    .prepare(
      "UPDATE alias_requests SET status = 'withdrawn', decided_at = ?3, decided_by = ?4 WHERE id = ?1 AND player_id = ?2 AND status = 'requested' RETURNING callsign",
    )
    .bind(input.id, input.playerId, input.now, `entrant:${input.playerId}`)
    .first<{ callsign: string }>();
  if (!r) throw codes.fail('NOT_FOUND', 'No such request waiting for the organiser.');
  await audit(db, input.now, `entrant:${input.playerId}`, 'alias.withdraw', r.callsign, null).run();
}

/** Statements that make `callsign` an approved alias of `playerId` (dropping a revoked row for it, so it stays unique). */
async function approveStmts(
  db: D1Database,
  playerId: number,
  callsign: string,
  organiser: string,
  reason: string,
  now: number,
): Promise<D1PreparedStatement[]> {
  const held = await holderOf(db, callsign);
  if (held) {
    if (held.playerId === playerId && held.kind === 'alias')
      throw codes.fail('ALIAS_UNAVAILABLE', `${callsign} is already an approved alias of ${held.holder}.`);
    throw codes.fail(
      'ALIAS_UNAVAILABLE',
      held.kind === 'registered' ? `${callsign} is registered to ${held.holder}.` : `${callsign} is already an alias of ${held.holder}.`,
    );
  }
  return [
    db.prepare("DELETE FROM player_aliases WHERE callsign = ?1 AND status = 'revoked'").bind(callsign),
    db.prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, ?2, 'approved', ?3)").bind(playerId, callsign, now),
    audit(db, now, `organiser:${organiser}`, 'alias.approve', callsign, reason, { player: playerId }),
    playerRescoreStmt(db, playerId, 'alias', now),
  ];
}

export async function approveAliasRequest(
  db: D1Database,
  input: { id: number; organiser: string; reason: string; now: number },
): Promise<{ callsign: string; playerId: number }> {
  const r = await db
    .prepare("SELECT player_id, callsign FROM alias_requests WHERE id = ?1 AND status = 'requested'")
    .bind(input.id)
    .first<{ player_id: number; callsign: string }>();
  if (!r) throw codes.fail('NOT_FOUND', `No alias request ${input.id} is waiting.`);
  await db.batch([
    ...(await approveStmts(db, r.player_id, r.callsign, input.organiser, input.reason, input.now)),
    db
      .prepare("UPDATE alias_requests SET status = 'approved', decided_at = ?2, decided_by = ?3, reason = ?4 WHERE id = ?1")
      .bind(input.id, input.now, `organiser:${input.organiser}`, input.reason),
  ]);
  return { callsign: r.callsign, playerId: r.player_id };
}

/** Organiser: approve an alias without a request. */
export async function addAlias(db: D1Database, input: { playerId: number; alias: string; organiser: string; reason: string; now: number }): Promise<string> {
  const call = parse(input.alias);
  await db.batch([
    ...(await approveStmts(db, input.playerId, call, input.organiser, input.reason, input.now)),
    db
      .prepare(
        "INSERT INTO alias_requests (player_id, callsign, status, requested_at, decided_at, decided_by, reason) VALUES (?1, ?2, 'approved', ?3, ?3, ?4, ?5)",
      )
      .bind(input.playerId, call, input.now, `organiser:${input.organiser}`, input.reason),
  ]);
  return call;
}

export async function rejectAliasRequest(db: D1Database, input: { id: number; organiser: string; reason: string; now: number }): Promise<string> {
  const r = await db
    .prepare(
      "UPDATE alias_requests SET status = 'rejected', decided_at = ?2, decided_by = ?3, reason = ?4 WHERE id = ?1 AND status = 'requested' RETURNING callsign",
    )
    .bind(input.id, input.now, `organiser:${input.organiser}`, input.reason)
    .first<{ callsign: string }>();
  if (!r) throw codes.fail('NOT_FOUND', `No alias request ${input.id} is waiting.`);
  await audit(db, input.now, `organiser:${input.organiser}`, 'alias.reject', r.callsign, input.reason).run();
  return r.callsign;
}

export async function revokeAlias(
  db: D1Database,
  input: { alias: string; organiser: string; reason: string; now: number },
): Promise<{ callsign: string; holder: string }> {
  const call = parse(input.alias);
  const held = await holderOf(db, call);
  if (!held || held.kind !== 'alias') throw codes.fail('NOT_FOUND', `${call} is not an approved alias.`);
  await db.batch([
    db.prepare("UPDATE player_aliases SET status = 'revoked' WHERE callsign = ?1 AND status = 'approved'").bind(call),
    db
      .prepare(
        "UPDATE alias_requests SET status = 'revoked', decided_at = ?2, decided_by = ?3, reason = ?4 WHERE callsign = ?1 AND player_id = ?5 AND status = 'approved'",
      )
      .bind(call, input.now, `organiser:${input.organiser}`, input.reason, held.playerId),
    audit(db, input.now, `organiser:${input.organiser}`, 'alias.revoke', call, input.reason, { player: held.playerId }),
    playerRescoreStmt(db, held.playerId, 'alias', input.now),
    // 032 (US3): a QRZ logbook linked for that callsign stops until it's moved to one they hold.
    db
      .prepare("UPDATE qrz_links SET paused = 'alias', paused_at = ?3, pull_state = NULL WHERE player_id = ?1 AND callsign = ?2")
      .bind(held.playerId, call, input.now),
  ]);
  return { callsign: call, holder: held.holder };
}
