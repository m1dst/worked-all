/**
 * `contest new` (008 research R4; FR-006): next year's rules file from a preset or a registered
 * contest, every date moved by whole years, written to a git-ignored file and validated. A club's
 * own contests are installation data (constitution II), so the default is
 * `data/private/contests/<id>.json`, and an `--out` git doesn't ignore is refused.
 */
import { validateContest } from '@worked-all/rules-engine';
import { parseArgs, refused, UsageError, type CommandResult } from './args.js';
import { notPrivate, type AdminContext } from './context.js';

const ISO = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z)$/;
export const CONTEST_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const DEFAULT_DIR = 'data/private/contests';

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Moves one ISO date-time by `years`; 29 February becomes 28 February in a common year. */
export function moveDate(text: string, years: number): { text: string; clamped: boolean } {
  const m = ISO.exec(text);
  if (!m) return { text, clamped: false };
  const y = Number(m[1]) + years;
  const clamped = m[2] === '02' && m[3] === '29' && !leap(y);
  return { text: `${String(y).padStart(4, '0')}-${m[2]}-${clamped ? '28' : m[3]}${m[4]}`, clamped };
}

export interface Moved {
  doc: Record<string, unknown>;
  fromYear: number;
  toYear: number;
  notes: string[];
}

/** The rules document with a new id and title and every date-time string moved (pure). */
export function moveContest(source: Record<string, unknown>, opts: { id: string; year?: number; title?: string }): Moved {
  const period = source.period as { start?: string } | undefined;
  const fromYear = Number(/^\d{4}/.exec(period?.start ?? '')?.[0]);
  if (!Number.isInteger(fromYear)) throw new UsageError('The source has no period.start to move from.');
  const toYear = opts.year ?? fromYear + 1;
  const years = toYear - fromYear;
  const notes: string[] = [];
  const yearWord = new RegExp(`\\b${fromYear}\\b`, 'g');

  const walk = (v: unknown, path: string): unknown => {
    if (typeof v === 'string') {
      const r = moveDate(v, years);
      if (r.clamped) notes.push(`${path}: 29 February doesn't exist in ${toYear}; moved to 28 February (${r.text}).`);
      return r.text;
    }
    if (Array.isArray(v)) return v.map((x, i) => walk(x, `${path}/${i}`));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, `${path}/${k}`)]));
    return v;
  };
  const doc = walk(source, '') as Record<string, unknown>;
  doc.id = opts.id;
  const oldTitle = String(source.title ?? '');
  doc.title = opts.title ?? (yearWord.test(oldTitle) ? oldTitle.replace(yearWord, String(toYear)) : oldTitle);
  if (!opts.title && doc.title === oldTitle) notes.push(`The title "${oldTitle}" has no year to move; set one with --title.`);
  // Free text may mention the year; it is the organiser's to review.
  const text = JSON.stringify(source.text ?? {});
  if (new RegExp(`\\b${fromYear}\\b`).test(text)) notes.push(`The rules text (text.*) mentions ${fromYear}; review it before publishing.`);
  return { doc, fromYear, toYear, notes };
}

export const NEW_USAGE = 'usage: contest new --from <preset or contest id> --id <new-id> [--year <yyyy>] [--title "…"] [--out <file>] [--force]';

export async function contestNew(c: AdminContext, argv: readonly string[]): Promise<CommandResult> {
  const a = parseArgs(argv);
  const from = a.get('from');
  const id = a.get('id');
  if (!from || !id) throw new UsageError(NEW_USAGE);
  if (!CONTEST_ID.test(id) || id.length > 64)
    throw new UsageError(`--id must be lower-case letters, digits and single hyphens (for example wae-2028), not "${id}".`);
  const yearArg = a.get('year');
  const year = yearArg === undefined ? undefined : Number(yearArg);
  if (year !== undefined && (!Number.isInteger(year) || year < 1900 || year > 2200)) throw new UsageError('--year must be a year, for example 2028.');
  const files = c.files;
  if (!files) throw new Error('contest new needs file access');
  const force = a.has('force');

  // The source: a shipped preset, or a registered contest's stored rules.
  let sourceText = await files.readPreset(from);
  let sourceKind = 'preset';
  if (sourceText === null) {
    const row = await c.db.prepare('SELECT rules_json FROM contests WHERE id = ?1').bind(from).first<{ rules_json: string }>();
    if (!row) return refused(`There is no preset or registered contest "${from}".`);
    sourceText = row.rules_json;
    sourceKind = 'registered contest';
  }
  if (!force) {
    if (await files.readPreset(id)) return refused(`A preset with id ${id} already exists; choose another --id (or --force).`);
    if (await c.db.prepare('SELECT 1 FROM contests WHERE id = ?1').bind(id).first())
      return refused(`Contest ${id} is already registered; choose another --id (or --force).`);
  }

  const out = a.get('out') ?? `${DEFAULT_DIR}/${id}.json`;
  if (!(await files.isPrivate(out))) return refused(notPrivate(out));
  if (files.exists(out) && !force) return refused(`${out} already exists; choose another --out (or --force to replace it).`);

  const moved = moveContest(JSON.parse(sourceText) as Record<string, unknown>, {
    id,
    ...(year !== undefined ? { year } : {}),
    ...(a.get('title') ? { title: a.get('title')! } : {}),
  });
  const v = validateContest(moved.doc);
  await files.write(out, JSON.stringify(moved.doc, null, 2) + '\n');
  const issues = [...(v.ok ? [] : v.errors), ...v.warnings].map((i) => `  ${i.severity === 'error' ? 'error  ' : 'warning'} ${i.path}: ${i.message}`);
  const text = [
    `Wrote ${out}: ${moved.doc.title} (${id}), moved from the ${sourceKind} ${from} by ${moved.toYear - moved.fromYear} year${Math.abs(moved.toYear - moved.fromYear) === 1 ? '' : 's'}.`,
    ...moved.notes.map((n) => `Note: ${n}`),
    v.ok ? 'It is valid.' : 'It has errors to fix before it can be registered:',
    ...issues,
    `Next: npm run admin -- contest rules ${out}, then contest draft ${out} --reason "…"`,
  ].join('\n');
  return {
    code: v.ok ? 0 : 1,
    text,
    json: {
      file: out,
      id,
      title: moved.doc.title,
      fromYear: moved.fromYear,
      toYear: moved.toYear,
      notes: moved.notes,
      valid: v.ok,
      errors: v.ok ? [] : v.errors,
      warnings: v.warnings,
    },
  };
}
