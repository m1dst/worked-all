/**
 * The Hall of Fame (006 US4; research R11): every scheme by year. Archived past schemes show their
 * published winners; this site's contests show their state until 007 finalises them.
 */
import { getArchive } from '../archive/store.js';

export type SiteState = 'In progress' | 'Results pending' | 'Final';

export interface HallOfFame {
  years: {
    year: number;
    schemes: (
      | { kind: 'site'; id: string; title: string; status: SiteState }
      | { kind: 'archive'; id: string; title: string; winners: { table: string; callsigns: string[] }[] }
    )[];
  }[];
}

export async function hallOfFameView(db: D1Database, now: number): Promise<HallOfFame> {
  const [schemes, winners, contests] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT id, title, year FROM archive_schemes ORDER BY year DESC, title'),
    db.prepare(
      `SELECT r.scheme_id, t.position, t.title, r.callsign FROM archive_rows r JOIN archive_tables t ON t.scheme_id = r.scheme_id AND t.position = r.table_position
        WHERE r.place = (SELECT MIN(place) FROM archive_rows x WHERE x.scheme_id = r.scheme_id AND x.table_position = r.table_position)
        ORDER BY r.scheme_id, t.position, r.row`,
    ),
    db.prepare(
      "SELECT id, title, status, starts_at, uploads_close_at FROM contests WHERE status <> 'draft' AND status <> 'published' ORDER BY starts_at DESC, id",
    ),
  ]);
  const byYear = new Map<number, HallOfFame['years'][number]['schemes']>();
  const add = (year: number, s: HallOfFame['years'][number]['schemes'][number]) => (byYear.get(year) ?? byYear.set(year, []).get(year)!).push(s);
  for (const c of contests!.results as { id: string; title: string; status: string; starts_at: number; uploads_close_at: number }[]) {
    const status: SiteState =
      c.status === 'final' ? 'Final' : c.status === 'judging' || (c.status === 'closed' && now >= c.uploads_close_at) ? 'Results pending' : 'In progress';
    add(new Date(c.starts_at * 1000).getUTCFullYear(), { kind: 'site', id: c.id, title: c.title, status });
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
