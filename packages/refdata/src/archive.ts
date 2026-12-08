/**
 * Archived past schemes (006 US4; data-model "Archive file"): the published standings of a scheme
 * run before this site, exactly as published. Validation reports every problem with its JSON path
 * so an organiser can fix a file before anything is stored (FR-019).
 */
import { validateCallsign } from './callsigns.js';

export const ARCHIVE_SCHEMA = 'worked-all/archive@1';
export const ARCHIVE_LIMITS = { tables: 50, rowsPerTable: 1000, extraColumns: 10 } as const;

export interface ArchiveRow {
  place: number;
  callsign: string;
  score: string;
  extra: string[];
}

export interface ArchiveTable {
  title: string;
  columns: string[];
  rows: ArchiveRow[];
}

export interface Archive {
  id: string;
  title: string;
  year: number;
  startsOn: string | null;
  endsOn: string | null;
  sourceUrl: string | null;
  note: string | null;
  tables: ArchiveTable[];
}

export interface ArchiveProblem {
  path: string;
  message: string;
}

export type ArchiveResult = { ok: true; archive: Archive } | { ok: false; problems: ArchiveProblem[] };

const ID = /^[a-z0-9-]{3,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, max: number) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;

export function validateArchive(input: unknown): ArchiveResult {
  const problems: ArchiveProblem[] = [];
  const fail = (path: string, message: string) => void problems.push({ path, message });
  if (!isObj(input)) return { ok: false, problems: [{ path: '', message: 'The file must be a JSON object.' }] };
  const x = input;
  if (x.schema !== ARCHIVE_SCHEMA) fail('schema', `schema must be "${ARCHIVE_SCHEMA}".`);
  if (typeof x.id !== 'string' || !ID.test(x.id)) fail('id', 'id must be 3–40 lower-case letters, digits or hyphens, e.g. "wac-2015".');
  if (!str(x.title, 120)) fail('title', 'title is required (at most 120 characters).');
  if (!Number.isInteger(x.year) || (x.year as number) < 1990 || (x.year as number) > 2100) fail('year', 'year must be a whole number from 1990 to 2100.');
  for (const k of ['startsOn', 'endsOn'] as const)
    if (x[k] !== undefined && x[k] !== null && (typeof x[k] !== 'string' || !DATE.test(x[k] as string))) fail(k, `${k} must be YYYY-MM-DD.`);
  if (
    x.sourceUrl !== undefined &&
    x.sourceUrl !== null &&
    (typeof x.sourceUrl !== 'string' || !/^https?:\/\/\S+$/.test(x.sourceUrl) || x.sourceUrl.length > 500)
  )
    fail('sourceUrl', 'sourceUrl must be an http(s) address of at most 500 characters.');
  if (x.note !== undefined && x.note !== null && !str(x.note, 500)) fail('note', 'note must be text of at most 500 characters.');

  const tables: ArchiveTable[] = [];
  if (!Array.isArray(x.tables) || x.tables.length === 0 || x.tables.length > ARCHIVE_LIMITS.tables)
    fail('tables', `tables must list 1–${ARCHIVE_LIMITS.tables} tables.`);
  else
    x.tables.forEach((t: unknown, ti: number) => {
      const p = `tables[${ti}]`;
      if (!isObj(t)) return fail(p, 'Each table must be an object.');
      if (!str(t.title, 120)) fail(`${p}.title`, 'title is required (at most 120 characters).');
      const columns = t.columns === undefined ? [] : t.columns;
      if (!Array.isArray(columns) || columns.length > ARCHIVE_LIMITS.extraColumns || !columns.every((c) => str(c, 40)))
        fail(`${p}.columns`, `columns must list at most ${ARCHIVE_LIMITS.extraColumns} headings of at most 40 characters.`);
      const ncols = Array.isArray(columns) ? columns.length : 0;
      const rows: ArchiveRow[] = [];
      if (!Array.isArray(t.rows) || t.rows.length === 0 || t.rows.length > ARCHIVE_LIMITS.rowsPerTable) {
        fail(`${p}.rows`, `rows must list 1–${ARCHIVE_LIMITS.rowsPerTable} rows.`);
      } else {
        const seen = new Map<string, number>();
        let lastPlace = 0;
        t.rows.forEach((r: unknown, ri: number) => {
          const rp = `${p}.rows[${ri}]`;
          if (!isObj(r)) return fail(rp, 'Each row must be an object.');
          if (!Number.isInteger(r.place) || (r.place as number) < 1) fail(`${rp}.place`, 'place must be a whole number from 1.');
          else if ((r.place as number) < lastPlace) fail(`${rp}.place`, `place ${r.place} comes after place ${lastPlace}: places must not go down.`);
          else lastPlace = r.place as number;
          const call = typeof r.callsign === 'string' ? validateCallsign(r.callsign) : null;
          if (!call) fail(`${rp}.callsign`, `"${String(r.callsign)}" isn't a valid callsign.`);
          else if (seen.has(call.normalised)) fail(`${rp}.callsign`, `${call.normalised} appears twice in this table (also row ${seen.get(call.normalised)}).`);
          else seen.set(call.normalised, ri);
          if (!str(r.score, 40)) fail(`${rp}.score`, 'score is required, as published (at most 40 characters).');
          const extra = r.extra === undefined ? [] : r.extra;
          if (!Array.isArray(extra) || extra.length !== ncols || !extra.every((e) => typeof e === 'string' && e.length <= 80))
            fail(`${rp}.extra`, `extra must give ${ncols} value(s), one per column, each at most 80 characters.`);
          if (call && Number.isInteger(r.place) && typeof r.score === 'string' && Array.isArray(extra))
            rows.push({ place: r.place as number, callsign: call.normalised, score: r.score, extra: extra as string[] });
        });
      }
      tables.push({ title: String(t.title ?? ''), columns: Array.isArray(columns) ? (columns as string[]) : [], rows });
    });

  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    archive: {
      id: x.id as string,
      title: x.title as string,
      year: x.year as number,
      startsOn: (x.startsOn as string | undefined) ?? null,
      endsOn: (x.endsOn as string | undefined) ?? null,
      sourceUrl: (x.sourceUrl as string | undefined) ?? null,
      note: (x.note as string | undefined) ?? null,
      tables,
    },
  };
}
