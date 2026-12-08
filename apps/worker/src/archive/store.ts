/**
 * Archived past schemes (006 US4; data-model "Archive"): stored exactly as validated, replaced
 * whole on re-import, one row removable on request. Every change is audited and bumps the Hall
 * of Fame's version.
 */
import type { Archive } from '@worked-all/refdata';
import { bumpSiteStmt } from '../public/versions.js';

function auditStmt(db: D1Database, at: number, actor: string, action: string, target: string, reason: string, detail?: unknown): D1PreparedStatement {
  return db
    .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(at, actor, action, target, reason, detail === undefined ? null : JSON.stringify(detail));
}

/** Stores (or replaces) a validated scheme in one batch. */
export async function importArchive(
  db: D1Database,
  a: Archive,
  input: { actor: string; reason: string; now: number },
): Promise<{ replaced: boolean; tables: number; rows: number }> {
  const replaced = !!(await db.prepare('SELECT 1 AS x FROM archive_schemes WHERE id = ?1').bind(a.id).first());
  const rows = a.tables.flatMap((t, ti) => t.rows.map((r, ri) => ({ t: ti, i: ri, p: r.place, c: r.callsign, s: r.score, x: JSON.stringify(r.extra) })));
  await db.batch([
    db.prepare('DELETE FROM archive_rows WHERE scheme_id = ?1').bind(a.id),
    db.prepare('DELETE FROM archive_tables WHERE scheme_id = ?1').bind(a.id),
    db.prepare('DELETE FROM archive_schemes WHERE id = ?1').bind(a.id),
    db
      .prepare(
        `INSERT INTO archive_schemes (id, title, year, starts_on, ends_on, source_url, note, imported_at, imported_by, reason)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
      )
      .bind(a.id, a.title, a.year, a.startsOn, a.endsOn, a.sourceUrl, a.note, input.now, input.actor, input.reason),
    db
      .prepare(
        `INSERT INTO archive_tables (scheme_id, position, title, columns_json)
         SELECT ?1, key, json_extract(value, '$.title'), json_extract(value, '$.columns') FROM json_each(?2)`,
      )
      .bind(a.id, JSON.stringify(a.tables.map((t) => ({ title: t.title, columns: JSON.stringify(t.columns) })))),
    db
      .prepare(
        `INSERT INTO archive_rows (scheme_id, table_position, row, place, callsign, score, extra_json)
         SELECT ?1, json_extract(value, '$.t'), json_extract(value, '$.i'), json_extract(value, '$.p'), json_extract(value, '$.c'), json_extract(value, '$.s'), json_extract(value, '$.x')
           FROM json_each(?2)`,
      )
      .bind(a.id, JSON.stringify(rows)),
    auditStmt(db, input.now, input.actor, 'archive.import', a.id, input.reason, { tables: a.tables.length, rows: rows.length, replaced }),
    bumpSiteStmt(db, 'hall-of-fame', input.now),
  ]);
  return { replaced, tables: a.tables.length, rows: rows.length };
}

/** Removes one person's row from a table (FR-028); the others keep their places as published. */
export async function removeArchiveRow(
  db: D1Database,
  input: { id: string; table: number; callsign: string; actor: string; reason: string; now: number },
): Promise<boolean> {
  const r = await db.batch([
    db
      .prepare('DELETE FROM archive_rows WHERE scheme_id = ?1 AND table_position = ?2 AND callsign = ?3')
      .bind(input.id, input.table, input.callsign.toUpperCase()),
    auditStmt(db, input.now, input.actor, 'archive.remove-row', `${input.id}:${input.table}`, input.reason),
    bumpSiteStmt(db, 'hall-of-fame', input.now),
  ]);
  return (r[0]!.meta.changes ?? 0) > 0;
}

export async function deleteArchive(db: D1Database, input: { id: string; actor: string; reason: string; now: number }): Promise<boolean> {
  const r = await db.batch([
    db.prepare('DELETE FROM archive_rows WHERE scheme_id = ?1').bind(input.id),
    db.prepare('DELETE FROM archive_tables WHERE scheme_id = ?1').bind(input.id),
    db.prepare('DELETE FROM archive_schemes WHERE id = ?1').bind(input.id),
    auditStmt(db, input.now, input.actor, 'archive.delete', input.id, input.reason),
    bumpSiteStmt(db, 'hall-of-fame', input.now),
  ]);
  return (r[2]!.meta.changes ?? 0) > 0;
}

export interface StoredScheme {
  id: string;
  title: string;
  year: number;
  startsOn: string | null;
  endsOn: string | null;
  sourceUrl: string | null;
  note: string | null;
  importedAt: number;
  importedBy: string;
  tables: { position: number; title: string; columns: string[]; rows: { place: number; callsign: string; score: string; extra: string[] }[] }[];
}

export async function listArchive(
  db: D1Database,
): Promise<{ id: string; title: string; year: number; tables: number; rows: number; importedAt: number; importedBy: string }[]> {
  return (
    await db
      .prepare(
        `SELECT s.id, s.title, s.year, s.imported_at AS importedAt, s.imported_by AS importedBy,
                (SELECT COUNT(*) FROM archive_tables t WHERE t.scheme_id = s.id) AS tables,
                (SELECT COUNT(*) FROM archive_rows r WHERE r.scheme_id = s.id) AS rows
           FROM archive_schemes s ORDER BY s.year DESC, s.id`,
      )
      .all<{ id: string; title: string; year: number; tables: number; rows: number; importedAt: number; importedBy: string }>()
  ).results;
}

export async function getArchive(db: D1Database, id: string): Promise<StoredScheme | null> {
  const [s, t, r] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT * FROM archive_schemes WHERE id = ?1').bind(id),
    db.prepare('SELECT position, title, columns_json FROM archive_tables WHERE scheme_id = ?1 ORDER BY position').bind(id),
    db.prepare('SELECT table_position, place, callsign, score, extra_json FROM archive_rows WHERE scheme_id = ?1 ORDER BY table_position, row').bind(id),
  ]);
  const scheme = s!.results[0] as Record<string, unknown> | undefined;
  if (!scheme) return null;
  const rows = r!.results as { table_position: number; place: number; callsign: string; score: string; extra_json: string }[];
  return {
    id: String(scheme.id),
    title: String(scheme.title),
    year: Number(scheme.year),
    startsOn: (scheme.starts_on as string | null) ?? null,
    endsOn: (scheme.ends_on as string | null) ?? null,
    sourceUrl: (scheme.source_url as string | null) ?? null,
    note: (scheme.note as string | null) ?? null,
    importedAt: Number(scheme.imported_at),
    importedBy: String(scheme.imported_by),
    tables: (t!.results as { position: number; title: string; columns_json: string }[]).map((x) => ({
      position: x.position,
      title: x.title,
      columns: JSON.parse(x.columns_json) as string[],
      rows: rows
        .filter((row) => row.table_position === x.position)
        .map((row) => ({ place: row.place, callsign: row.callsign, score: row.score, extra: JSON.parse(row.extra_json) as string[] })),
    })),
  };
}
