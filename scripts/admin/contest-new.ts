/**
 * `contest new` (008 research R4; FR-006): next year's rules file from a preset or a registered
 * contest, every date moved by whole years, written to a git-ignored file and validated. A club's
 * own contests are installation data (constitution II), so the default is
 * `data/private/contests/<id>.json`, and an `--out` git doesn't ignore is refused.
 */
import { MoveError, moveContest as moveFn, moveDate, validateContest, type Moved } from '@worked-all/rules-engine';
import { parseArgs, refused, UsageError, type CommandResult } from './args.js';
import { notPrivate, type AdminContext } from './context.js';

export const CONTEST_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const DEFAULT_DIR = 'data/private/contests';

/** Moving by whole years lives in the engine package (010 T003), shared with the playground. */
export { moveDate, type Moved };

export function moveContest(source: Record<string, unknown>, opts: { id: string; year?: number; title?: string }): Moved {
  try {
    return moveFn(source, opts);
  } catch (e) {
    if (e instanceof MoveError) throw new UsageError(e.message);
    throw e;
  }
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
