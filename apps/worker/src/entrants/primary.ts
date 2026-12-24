/**
 * Switching an account's primary callsign to one of its approved aliases (040; research R3). The
 * old primary becomes an approved alias, so it still signs in and still counts. One implementation
 * for the account page, the organiser's account page and `aliases primary`.
 *
 * One batch, led by a precondition that aborts it (writing nothing) unless, when it runs, the
 * primary is still the one read, the account isn't deleted, the alias is still the account's and
 * approved, and an entrant's own switch is outside the 24-hour limit (FR-016, FR-017). The order
 * keeps each table's UNIQUE (callsign): the alias row takes the old primary while the new one is
 * still only an alias, then the player takes the new one.
 */
import { isoUtc } from '@sdarc/radio-kit/ham';
import { playerRescoreStmt } from '../entries/service.js';
import { codes } from '../http/errors.js';
import { actorPhrase } from '../organisers/role.js';
import { bumpPlayerContestsStmt } from '../public/versions.js';
import { validateEntrantCallsign } from './registration.js';

/** The longest organiser reason (as organisers/guard.ts and the account_notices CHECK). */
const REASON_MAX = 300;

/** An entrant may switch once in this many seconds (FR-016); organisers aren't limited. */
export const SWITCH_INTERVAL = 86_400;

/** D1's error when the precondition picks `json('refused')` (as moderation.ts). */
const PRECONDITION_FAILED = /malformed JSON/i;

export interface SwitchInput {
  playerId: number;
  /** The approved alias to make the primary; normalised like other callsign input. */
  to: string;
  /** `entrant:<id>` or `organiser:<CALL>`. */
  actor: string;
  /** The organiser's reason; null for an entrant's own switch. */
  reason: string | null;
  now: number;
  by: 'entrant' | 'organiser';
}

export interface SwitchResult {
  from: string;
  to: string;
  /** Contests asked to re-score the entrant. */
  contests: number;
}

interface Current {
  callsign: string;
  aliasId: number | null;
  changedAt: number | null;
}

async function current(db: D1Database, playerId: number, to: string): Promise<Current | null> {
  const r = await db
    .prepare(
      `SELECT p.callsign,
              (SELECT a.id FROM player_aliases a WHERE a.player_id = p.id AND a.callsign = ?2 AND a.status = 'approved') AS alias_id,
              (SELECT i.primary_changed_at FROM player_identity i WHERE i.player_id = p.id) AS changed_at
         FROM players p WHERE p.id = ?1 AND p.status <> 'deleted'`,
    )
    .bind(playerId, to)
    .first<{ callsign: string; alias_id: number | null; changed_at: number | null }>();
  return r ? { callsign: r.callsign, aliasId: r.alias_id, changedAt: r.changed_at } : null;
}

/** Why the switch can't happen now, or null if it can. */
function refusal(now: Current | null, to: string, input: SwitchInput): ReturnType<typeof codes.fail> | null {
  if (!now) return codes.fail('NOT_FOUND', 'No such account.');
  if (now.aliasId === null) return codes.fail('NOT_AN_APPROVED_ALIAS', `${to} isn't one of ${now.callsign}'s approved callsigns.`, { field: 'callsign' });
  if (input.by === 'entrant' && now.changedAt !== null && input.now < now.changedAt + SWITCH_INTERVAL) {
    const at = isoUtc(now.changedAt + SWITCH_INTERVAL);
    return codes.fail('SWITCH_TOO_SOON', `You changed your main callsign less than a day ago. You can change it again at ${at}.`, { allowedAt: at });
  }
  return null;
}

export async function switchPrimary(db: D1Database, input: SwitchInput): Promise<SwitchResult> {
  const v = validateEntrantCallsign(input.to);
  if (!v.ok) throw codes.fail('VALIDATION_FAILED', v.message, { field: 'callsign', ...v.details });
  const reason = input.reason?.trim() || null;
  if (input.by === 'organiser' && (!reason || reason.length > REASON_MAX))
    throw codes.fail('VALIDATION_FAILED', `Give a reason (up to ${REASON_MAX} characters); it goes in the audit trail.`, { field: 'reason' });
  const to = v.callsign;
  const before = await current(db, input.playerId, to);
  const refused = refusal(before, to, input);
  if (refused) throw refused;
  const { callsign: from, aliasId } = before!;
  const { playerId, now, actor } = input;

  const stmts = [
    db
      .prepare(
        `SELECT CASE
           WHEN (SELECT callsign FROM players WHERE id = ?1 AND status <> 'deleted') IS NOT ?2 THEN json('refused')
           WHEN NOT EXISTS (SELECT 1 FROM player_aliases WHERE id = ?3 AND player_id = ?1 AND callsign = ?4 AND status = 'approved') THEN json('refused')
           WHEN ?5 = 1 AND (SELECT primary_changed_at FROM player_identity WHERE player_id = ?1) > ?6 - ?7 THEN json('refused')
         END`,
      )
      .bind(playerId, from, aliasId, to, input.by === 'entrant' ? 1 : 0, now, SWITCH_INTERVAL),
    // Accounts made before migration 0026 was applied have their row already; this is a guard.
    db.prepare('INSERT OR IGNORE INTO player_identity (player_id, fingerprint_callsign) VALUES (?1, ?2)').bind(playerId, from),
    // Registration allows a callsign whose alias was revoked; drop that row so the old primary fits.
    db.prepare("DELETE FROM player_aliases WHERE callsign = ?1 AND status = 'revoked'").bind(from),
    db.prepare('UPDATE player_aliases SET callsign = ?2 WHERE id = ?1').bind(aliasId, from),
    db.prepare('UPDATE players SET callsign = ?2, updated_at = ?3 WHERE id = ?1').bind(playerId, to, now),
    db.prepare('UPDATE player_identity SET primary_changed_at = ?2 WHERE player_id = ?1').bind(playerId, now),
    db
      .prepare(
        "INSERT INTO alias_requests (player_id, callsign, status, requested_at, decided_at, decided_by, reason) VALUES (?1, ?2, 'approved', ?3, ?3, ?4, ?5)",
      )
      .bind(playerId, from, now, actor, `Primary callsign switched to ${to}`),
    db
      .prepare("INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, 'entrant.primary', ?3, ?4, ?5)")
      .bind(now, actor, from, reason, JSON.stringify({ player: playerId, from, to })),
    playerRescoreStmt(db, playerId, 'alias', now),
    bumpPlayerContestsStmt(db, playerId, now),
  ];
  // An organiser's switch tells the entrant (R8): one notice per account, the latest replacing any other.
  if (input.by === 'organiser')
    stmts.push(
      db
        .prepare(
          `INSERT INTO account_notices (player_id, kind, detail_json, reason, at) VALUES (?1, 'primary-switched', ?2, ?3, ?4)
           ON CONFLICT (player_id) DO UPDATE SET kind = excluded.kind, detail_json = excluded.detail_json, reason = excluded.reason, at = excluded.at`,
        )
        .bind(playerId, JSON.stringify({ from, to }), reason, now),
    );

  let results: D1Result[];
  try {
    results = await db.batch(stmts);
  } catch (e) {
    if (!(e instanceof Error) || !PRECONDITION_FAILED.test(e.message)) throw e;
    const again = refusal(await current(db, playerId, to), to, input);
    // The primary changed, or the alias went, at the same moment: the caller reloads and retries.
    if (again && again.code !== 'NOT_AN_APPROVED_ALIAS') throw again;
    throw codes.fail('PRIMARY_CHANGED', 'The callsigns on this account changed at the same moment. Reload and try again.');
  }
  return { from, to, contests: results[8]?.meta.changes ?? 0 };
}

/** "2E0WHQ's main callsign was changed to M9WHQ by M0AAA: <reason>", for the organisers' email. */
export function switchNoticeText(r: { from: string; to: string }, actor: string, reason: string): string {
  return `${r.from}'s main callsign was changed to ${r.to} ${actorPhrase(actor)}: ${reason}`;
}
