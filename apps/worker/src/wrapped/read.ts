/**
 * 029 (ADR-0030; research R2, R3): the contacts that count in a Year on the Air, read for the
 * organiser's local-Node command. Never called in a Worker request.
 *
 * A member's contact counts when it lies in some open or closed contest's period without being
 * excluded from that contest (a Replace removal or a judge's disallowance), isn't covered by an
 * active disallowance, and wasn't logged under one of the member's revoked aliases.
 */
import type { EngineQso } from '@worked-all/rules-engine';
import { CONTACT_COLUMNS, engineQsoOf, type ContactRow } from '../scoring/contacts.js';

/** Rows per page: keeps each D1 response small for a 100,000-contact member (R3). */
export const WRAPPED_PAGE = 5_000;

const COUNTS = `
  EXISTS (
    SELECT 1 FROM contests k
     WHERE k.status IN ('open', 'closed') AND c.qso_at >= k.starts_at AND c.qso_at < k.ends_at
       AND NOT EXISTS (SELECT 1 FROM contact_exclusions x WHERE x.player_id = c.player_id AND x.contest_id = k.id AND x.fingerprint = c.fingerprint))
  AND NOT EXISTS (
    SELECT 1 FROM adjustments a
     WHERE a.kind = 'disallow' AND a.undone_at IS NULL AND a.player_id = c.player_id AND a.fingerprint = c.fingerprint)
  AND NOT (c.station_source = 'station_callsign' AND EXISTS (
    SELECT 1 FROM player_aliases r WHERE r.player_id = c.player_id AND r.status = 'revoked' AND r.callsign = c.station_call))`;

async function readCounting(db: D1Database, playerId: number, from: number, to: number, page: number): Promise<EngineQso[]> {
  const out: EngineQso[] = [];
  let at = from - 1;
  let fp = '';
  for (;;) {
    const rows = (
      await db
        .prepare(
          `SELECT ${CONTACT_COLUMNS} FROM contacts c
            WHERE c.player_id = ?1 AND c.qso_at >= ?2 AND c.qso_at < ?3 AND (c.qso_at > ?4 OR (c.qso_at = ?4 AND c.fingerprint > ?5))
              AND ${COUNTS}
            ORDER BY c.qso_at, c.fingerprint LIMIT ?6`,
        )
        .bind(playerId, from, to, at, fp, page)
        .all<ContactRow>()
    ).results;
    for (const r of rows) out.push(engineQsoOf(r, ''));
    if (rows.length < page) return out;
    const last = rows[rows.length - 1]!;
    at = last.qso_at;
    fp = last.fingerprint;
  }
}

/** The member's contacts that count in `[from, to)`. */
export function contactsThatCount(db: D1Database, playerId: number, from: number, to: number, page = WRAPPED_PAGE): Promise<EngineQso[]> {
  return readCounting(db, playerId, from, to, page);
}

/** The member's contacts that count before `before` (for "new for you" and "change on last year"). */
export function earlierContacts(db: D1Database, playerId: number, before: number, page = WRAPPED_PAGE): Promise<EngineQso[]> {
  return readCounting(db, playerId, 0, before, page);
}

export interface WrappedMember {
  playerId: number;
  callsign: string;
  choice: 'public' | 'private' | 'none';
  aliases: string[];
}

/** Active members (not suspended or deleted), by callsign, with their choice and approved aliases. */
export async function membersForYear(db: D1Database): Promise<WrappedMember[]> {
  const rows = (
    await db
      .prepare(
        `SELECT p.id, p.callsign, p.wrapped_choice AS choice,
                (SELECT json_group_array(a.callsign) FROM (SELECT callsign FROM player_aliases WHERE player_id = p.id AND status = 'approved' ORDER BY callsign) a) AS aliases
           FROM players p WHERE p.status = 'active' ORDER BY p.callsign`,
      )
      .all<{ id: number; callsign: string; choice: WrappedMember['choice']; aliases: string }>()
  ).results;
  return rows.map((r) => ({ playerId: r.id, callsign: r.callsign, choice: r.choice, aliases: JSON.parse(r.aliases) as string[] }));
}
