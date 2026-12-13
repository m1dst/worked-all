/**
 * The Hall of Fame (006 US4; research R11): every scheme by year. Archived past schemes show their
 * published winners; this site's contests show their state until 007 finalises them.
 */
import { getArchive } from '../archive/store.js';
import { homeFlag } from './countries.js';
import { awardsInShowingOrder } from './award-order.js';

export type SiteState = 'In progress' | 'Results pending' | 'Final';

/** A site table's winners; 028: `flags` is parallel to `callsigns` (null where a winner has no home country). */
export interface SiteWinners {
  table: string;
  callsigns: string[];
  flags: (string | null)[];
  /** A whole-contest award (the overall winner): shown last, set apart. */
  whole: boolean;
}

export interface HallOfFame {
  years: {
    year: number;
    schemes: (
      | { kind: 'site'; id: string; title: string; status: SiteState; winners?: SiteWinners[] }
      | { kind: 'archive'; id: string; title: string; winners: { table: string; callsigns: string[] }[] }
    )[];
  }[];
}

export async function hallOfFameView(db: D1Database, now: number): Promise<HallOfFame> {
  const [schemes, winners, contests, siteWinners] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT id, title, year FROM archive_schemes ORDER BY year DESC, title'),
    db.prepare(
      `SELECT r.scheme_id, t.position, t.title, r.callsign FROM archive_rows r JOIN archive_tables t ON t.scheme_id = r.scheme_id AND t.position = r.table_position
        WHERE r.place = (SELECT MIN(place) FROM archive_rows x WHERE x.scheme_id = r.scheme_id AND x.table_position = r.table_position)
        ORDER BY r.scheme_id, t.position, r.row`,
    ),
    db.prepare(
      "SELECT id, title, status, starts_at, uploads_close_at, CASE WHEN status = 'final' THEN rules_json END AS rules_json FROM contests WHERE status <> 'draft' AND status <> 'published' ORDER BY starts_at DESC, id",
    ),
    // 007: a final contest's award winners, from its current results revision.
    db.prepare(
      `SELECT a.contest_id, a.award_id, a.title, a.segment, a.callsign, he.home_entity AS home FROM award_results a
        LEFT JOIN entries he ON he.contest_id = a.contest_id AND he.player_id = a.player_id
        WHERE a.player_id IS NOT NULL AND a.place = 1
          AND a.revision = (SELECT MAX(revision) FROM result_revisions r WHERE r.contest_id = a.contest_id)
        ORDER BY a.contest_id, a.award_id, a.seq`,
    ),
  ]);
  const sw = siteWinners!.results as { contest_id: string; award_id: string; title: string; segment: string | null; callsign: string; home: string | null }[];
  const byYear = new Map<number, HallOfFame['years'][number]['schemes']>();
  const add = (year: number, s: HallOfFame['years'][number]['schemes'][number]) => (byYear.get(year) ?? byYear.set(year, []).get(year)!).push(s);
  for (const c of contests!.results as {
    id: string;
    title: string;
    status: string;
    starts_at: number;
    uploads_close_at: number;
    rules_json: string | null;
  }[]) {
    const status: SiteState =
      c.status === 'final' ? 'Final' : c.status === 'judging' || (c.status === 'closed' && now >= c.uploads_close_at) ? 'Results pending' : 'In progress';
    const tables = new Map<string, SiteWinners & { id: string; segment: string | null }>();
    for (const x of sw.filter((x) => x.contest_id === c.id)) {
      const t =
        tables.get(x.award_id) ??
        tables.set(x.award_id, { id: x.award_id, segment: x.segment, table: x.title, callsigns: [], flags: [], whole: x.segment === null }).get(x.award_id)!;
      t.callsigns.push(x.callsign);
      t.flags.push(homeFlag(x.home).flag ?? null);
    }
    add(new Date(c.starts_at * 1000).getUTCFullYear(), {
      kind: 'site',
      id: c.id,
      title: c.title,
      status,
      // Period awards first in the rules' order, the whole-contest awards last (owner, 2026-12-13).
      ...(c.status === 'final'
        ? {
            winners: awardsInShowingOrder(
              [...tables.values()],
              ((c.rules_json ? JSON.parse(c.rules_json) : {}) as { awards?: { id: string }[] }).awards?.map((a) => a.id) ?? [],
            ).map((w) => ({ table: w.table, callsigns: w.callsigns, flags: w.flags, whole: w.whole })),
          }
        : {}),
    });
  }
  const w = winners!.results as { scheme_id: string; position: number; title: string; callsign: string }[];
  for (const s of schemes!.results as { id: string; title: string; year: number }[]) {
    const tables = new Map<number, { table: string; callsigns: string[] }>();
    for (const x of w.filter((x) => x.scheme_id === s.id))
      (tables.get(x.position) ?? tables.set(x.position, { table: x.title, callsigns: [] }).get(x.position)!).callsigns.push(x.callsign);
    add(s.year, { kind: 'archive', id: s.id, title: s.title, winners: [...tables.values()] });
  }
  return { years: [...byYear.entries()].sort((a, b) => b[0] - a[0]).map(([year, schemes]) => ({ year, schemes })) };
}

/** An archived scheme as published (no import details beyond the source). */
export async function archivedSchemeView(db: D1Database, id: string) {
  const s = await getArchive(db, id);
  if (!s) return null;
  return {
    id: s.id,
    title: s.title,
    year: s.year,
    startsOn: s.startsOn,
    endsOn: s.endsOn,
    sourceUrl: s.sourceUrl,
    note: s.note,
    tables: s.tables.map((t) => ({ title: t.title, columns: t.columns, rows: t.rows })),
  };
}
