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

/**
 * The member's finalised schemes in the edition's year (spec US2 card 13): each contest whose
 * newest results revision was published in `[from, to)`, with the member's best place, first award,
 * fun awards (by label) and current certificates. Empty when they took part in none.
 */
export async function schemesOf(
  db: D1Database,
  playerId: number,
  from: number,
  to: number,
  funLabel: (kind: string) => string,
): Promise<{ contest: string; title: string; place?: number; award?: string; fun: string[]; certificates: number }[]> {
  const rows = (
    await db
      .prepare(
        `WITH latest AS (
           SELECT contest_id, MAX(revision) AS revision FROM result_revisions GROUP BY contest_id
         )
         SELECT k.id, k.title, l.revision,
                (SELECT MIN(r.rank) FROM result_rows r WHERE r.contest_id = k.id AND r.revision = l.revision AND r.player_id = ?1) AS place,
                (SELECT a.title FROM award_results a WHERE a.contest_id = k.id AND a.revision = l.revision AND a.player_id = ?1 ORDER BY a.place, a.seq LIMIT 1) AS award,
                (SELECT json_group_array(f.kind) FROM (SELECT DISTINCT kind FROM fun_award_results WHERE contest_id = k.id AND revision = l.revision AND player_id = ?1 ORDER BY kind) f) AS fun,
                (SELECT COUNT(*) FROM certificates c WHERE c.contest_id = k.id AND c.player_id = ?1 AND c.superseded_in IS NULL) AS certificates
           FROM latest l
           JOIN result_revisions v ON v.contest_id = l.contest_id AND v.revision = l.revision
           JOIN contests k ON k.id = l.contest_id
          WHERE v.published_at >= ?2 AND v.published_at < ?3
          ORDER BY v.published_at, k.id`,
      )
      .bind(playerId, from, to)
      .all<{ id: string; title: string; place: number | null; award: string | null; fun: string; certificates: number }>()
  ).results;
  return rows
    .filter((r) => r.place !== null || r.certificates > 0)
    .map((r) => ({
      contest: r.id,
      title: r.title,
      ...(r.place !== null ? { place: r.place } : {}),
      ...(r.award ? { award: r.award } : {}),
      fun: (JSON.parse(r.fun) as string[]).map(funLabel),
      certificates: r.certificates,
    }));
}
