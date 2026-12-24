/**
 * 029 Year on the Air: what the public endpoints read (contracts/http.md). Stored figures only;
 * nothing is scored here. A member's story is one statement; the club card one more.
 */
import { codes } from '../http/errors.js';

const CALL = /^[A-Z0-9/]{3,20}$/;
const YEAR = /^\d{4}$/;

export type MemberView =
  | { status: 'ok'; year: number; period: { from: number; to: number }; club: { name: string | null }; member: unknown; avatar: { version: number } | null }
  | { status: 'private'; year: number; callsign: string }
  | { status: 'redirect'; callsign: string }
  | { status: 'none'; year: number };

/** Validates the path: a 4-digit year and a callsign, upper-cased. */
export function parsePath(year: string, callsign?: string): { year: number; callsign: string } {
  const call = (callsign ?? '').toUpperCase();
  if (!YEAR.test(year)) throw codes.fail('VALIDATION_FAILED', 'The year must have 4 digits.', { field: 'year' });
  if (callsign !== undefined && !CALL.test(call)) throw codes.fail('VALIDATION_FAILED', "That isn't a callsign.", { field: 'callsign' });
  return { year: Number(year), callsign: call };
}

const parseName = (json: string | null): string | null => {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as unknown;
    return typeof v === 'string' && v ? v : null;
  } catch {
    return null;
  }
};

interface MemberRow {
  callsign: string;
  status: string;
  choice: string;
  via_alias: number;
  figures_json: string | null;
  period_from: number | null;
  period_to: number | null;
  published_at: number | null;
  avatar: number | null;
  club: string | null;
}

/** A member's story, with the ETag that changes when it or their choice does. */
export async function memberView(db: D1Database, year: number, callsign: string): Promise<{ view: MemberView; etag: string }> {
  const r = await db
    .prepare(
      `SELECT p.callsign, p.status, p.wrapped_choice AS choice, (p.callsign <> ?2) AS via_alias,
              m.figures_json, y.period_from, y.period_to, y.published_at,
              (SELECT id FROM avatars WHERE player_id = p.id AND state = 'approved') AS avatar,
              (SELECT value_json FROM settings WHERE key = 'club.name') AS club
         FROM players p
         LEFT JOIN wrapped_years y ON y.year = ?1 AND y.showing = 1
         LEFT JOIN wrapped_members m ON m.year = y.year AND m.player_id = p.id
        WHERE p.id = (SELECT id FROM players WHERE callsign = ?2
                      UNION ALL SELECT player_id FROM player_aliases WHERE callsign = ?2 AND status = 'approved' LIMIT 1)`,
    )
    .bind(year, callsign)
    .first<MemberRow>();
  const none = { view: { status: 'none', year } as MemberView, etag: `"none:${year}"` };
  if (!r || r.status !== 'active' || r.choice === 'none' || r.figures_json === null || r.published_at === null) return none;
  if (r.via_alias) return { view: { status: 'redirect', callsign: r.callsign }, etag: `"redirect:${r.callsign}"` };
  // 040: the callsign is in the story, so a primary switch must change the ETag too.
  const etag = `"${r.published_at}:${r.choice}:${r.avatar ?? 0}:${r.callsign}"`;
  if (r.choice === 'private') return { view: { status: 'private', year, callsign: r.callsign }, etag };
  return {
    view: {
      status: 'ok',
      year,
      period: { from: r.period_from!, to: r.period_to! },
      club: { name: parseName(r.club) },
      member: JSON.parse(r.figures_json) as unknown,
      avatar: r.avatar === null ? null : { version: r.avatar },
    },
    etag,
  };
}

export type ClubView =
  | { status: 'ok'; year: number; period: { from: number; to: number }; club: { name: string | null; logoUrl: string | null }; figures: unknown }
  | { status: 'none'; year: number };

/** The club card, or none when the edition isn't showing or had too few members for one. */
export async function clubView(db: D1Database, year: number): Promise<ClubView> {
  const r = await db
    .prepare(
      `SELECT y.period_from, y.period_to, c.figures_json,
              (SELECT value_json FROM settings WHERE key = 'club.name') AS club,
              (SELECT value_json FROM settings WHERE key = 'club.logo') AS logo
         FROM wrapped_years y JOIN wrapped_club c ON c.year = y.year
        WHERE y.year = ?1 AND y.showing = 1`,
    )
    .bind(year)
    .first<{ period_from: number; period_to: number; figures_json: string; club: string | null; logo: string | null }>();
  if (!r) return { status: 'none', year };
  const figures = JSON.parse(r.figures_json) as { publicMembers?: string[] };
  // Publish recorded who was public then; link only those whose story is public now (R13, FR-016).
  if (figures.publicMembers?.length) {
    const now = await db
      .prepare(
        "SELECT callsign FROM players WHERE status = 'active' AND wrapped_choice = 'public' AND callsign IN (SELECT value FROM json_each(?1)) ORDER BY callsign",
      )
      .bind(JSON.stringify(figures.publicMembers))
      .all<{ callsign: string }>();
    figures.publicMembers = now.results.map((x) => x.callsign);
  }
  return {
    status: 'ok',
    year,
    period: { from: r.period_from, to: r.period_to },
    club: { name: parseName(r.club), logoUrl: parseName(r.logo) },
    figures,
  };
}

/** The newest showing edition, for the home banner. */
export const SHOWING_SQL = 'SELECT year, published_at FROM wrapped_years WHERE showing = 1 ORDER BY year DESC LIMIT 1';

/** The signed-in member's own story for a showing edition, whatever their choice except `none`. */
export async function ownView(db: D1Database, year: number, playerId: number): Promise<MemberView> {
  const r = await db
    .prepare(
      `SELECT p.wrapped_choice AS choice, m.figures_json, y.period_from, y.period_to,
              (SELECT id FROM avatars WHERE player_id = p.id AND state = 'approved') AS avatar,
              (SELECT value_json FROM settings WHERE key = 'club.name') AS club
         FROM players p
         JOIN wrapped_years y ON y.year = ?1 AND y.showing = 1
         JOIN wrapped_members m ON m.year = y.year AND m.player_id = p.id
        WHERE p.id = ?2`,
    )
    .bind(year, playerId)
    .first<{ choice: string; figures_json: string; period_from: number; period_to: number; avatar: number | null; club: string | null }>();
  if (!r || r.choice === 'none') return { status: 'none', year };
  return {
    status: 'ok',
    year,
    period: { from: r.period_from, to: r.period_to },
    club: { name: parseName(r.club) },
    member: JSON.parse(r.figures_json) as unknown,
    avatar: r.avatar === null ? null : { version: r.avatar },
  };
}
