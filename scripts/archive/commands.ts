/**
 * The organiser's archive commands (006 contracts/cli.md): past SDARC schemes as published.
 * Runtime-neutral (D1 binding from the CLI or the tests). Files live in data/private/archive/ and
 * never in the repository.
 */
import { validateArchive } from '@worked-all/refdata';
import { deleteArchive, getArchive, importArchive, listArchive, removeArchiveRow } from '../../apps/worker/src/archive/store.js';
import { table, UsageError } from '../entrants/commands.js';

export { UsageError };

export interface CommandContext {
  db: D1Database | null;
  now: number;
  actor: string;
  readFile(path: string): Promise<string>;
}

export interface CommandResult {
  code: 0 | 1 | 2;
  text: string;
  json: unknown;
}

const ok = (text: string, json: unknown): CommandResult => ({ code: 0, text, json });
const refused = (text: string, json: unknown = { error: text }): CommandResult => ({ code: 1, text, json });
const USAGE =
  'usage: archive <validate <file> | import <file> --reason "…" | list | show <id> | remove-row <id> <table> <CALLSIGN> --reason "…" | delete <id> --reason "…">';

/** Commands that need no database. */
export const OFFLINE = new Set(['validate']);

export function parseArgs(argv: readonly string[]): { positional: string[]; flags: Map<string, string> } {
  const positional: string[] = [];
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i]!;
    if (x === '--json' || x === '--yes') continue;
    if (x.startsWith('--')) {
      const v = argv[++i];
      if (v === undefined) throw new UsageError(`${x} needs a value`);
      flags.set(x.slice(2), v);
    } else positional.push(x);
  }
  if (positional[0] === 'archive') positional.shift();
  return { positional, flags };
}

function reasonOf(flags: Map<string, string>): string {
  const r = (flags.get('reason') ?? '').trim();
  if (!r) throw new UsageError('This command needs --reason "<why>" (it is recorded in the audit trail).');
  if (r.length > 300) throw new UsageError('A reason can be at most 300 characters.');
  return r;
}

async function load(c: CommandContext, file: string | undefined) {
  if (!file) throw new UsageError(USAGE);
  let json: unknown;
  try {
    json = JSON.parse(await c.readFile(file));
  } catch (e) {
    return { result: refused(`Can't read ${file} as JSON: ${e instanceof Error ? e.message : String(e)}`) };
  }
  const v = validateArchive(json);
  if (!v.ok)
    return {
      result: refused(
        [`${file} has ${v.problems.length} problem(s); nothing was stored:`, ...v.problems.map((p) => `  ${p.path || '(file)'}: ${p.message}`)].join('\n'),
        { problems: v.problems },
      ),
    };
  return { archive: v.archive };
}

export async function runCommand(c: CommandContext, argv: readonly string[]): Promise<CommandResult> {
  try {
    const { positional: p, flags } = parseArgs(argv);
    const cmd = p[0];
    const db = () => {
      if (!c.db) throw new Error('No database');
      return c.db;
    };
    switch (cmd) {
      case 'validate': {
        const r = await load(c, p[1]);
        if (r.result) return r.result;
        const rows = r.archive!.tables.reduce((n, t) => n + t.rows.length, 0);
        return ok(`valid: ${r.archive!.tables.length} table(s), ${rows} row(s).`, { valid: true, tables: r.archive!.tables.length, rows });
      }
      case 'import': {
        const reason = reasonOf(flags);
        const r = await load(c, p[1]);
        if (r.result) return r.result;
        const done = await importArchive(db(), r.archive!, { actor: `organiser:${c.actor}`, reason, now: c.now });
        return ok(`${done.replaced ? 'Replaced' : 'Imported'} ${r.archive!.id} (${r.archive!.title}): ${done.tables} table(s), ${done.rows} row(s).`, {
          id: r.archive!.id,
          ...done,
        });
      }
      case 'list': {
        const rows = await listArchive(db());
        if (!rows.length) return ok('No archived schemes.', []);
        return ok(
          table(
            ['Id', 'Year', 'Title', 'Tables', 'Rows', 'Imported by'],
            rows.map((r) => [r.id, r.year, r.title, r.tables, r.rows, r.importedBy]),
          ),
          rows,
        );
      }
      case 'show': {
        if (!p[1]) throw new UsageError(USAGE);
        const s = await getArchive(db(), p[1]);
        if (!s) return refused(`No archived scheme ${p[1]}.`);
        const text = [`${s.title} (${s.year})${s.sourceUrl ? `  ${s.sourceUrl}` : ''}`];
        for (const t of s.tables) {
          text.push('', `[${t.position}] ${t.title}`);
          text.push(
            table(
              ['Place', 'Callsign', 'Score', ...t.columns],
              t.rows.map((r) => [r.place, r.callsign, r.score, ...r.extra]),
            ),
          );
        }
        return ok(text.join('\n'), s);
      }
      case 'remove-row': {
        const reason = reasonOf(flags);
        const [, id, pos, call] = p;
        if (!id || pos === undefined || !call || !/^\d+$/.test(pos))
          throw new UsageError('usage: archive remove-row <id> <table-position> <CALLSIGN> --reason "…"');
        const removed = await removeArchiveRow(db(), { id, table: Number(pos), callsign: call, actor: `organiser:${c.actor}`, reason, now: c.now });
        return removed
          ? ok(`Removed ${call.toUpperCase()} from ${id} table ${pos}.`, { removed: true })
          : refused(`${call.toUpperCase()} isn't in ${id} table ${pos}.`);
      }
      case 'delete': {
        const reason = reasonOf(flags);
        if (!p[1]) throw new UsageError(USAGE);
        return (await deleteArchive(db(), { id: p[1], actor: `organiser:${c.actor}`, reason, now: c.now }))
          ? ok(`Deleted ${p[1]}.`, { deleted: true })
          : refused(`No archived scheme ${p[1]}.`);
      }
      default:
        throw new UsageError(USAGE);
    }
  } catch (e) {
    if (e instanceof UsageError) return { code: 2, text: e.message, json: { error: e.message } };
    throw e;
  }
}
