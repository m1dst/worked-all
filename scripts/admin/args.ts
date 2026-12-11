/**
 * The shared option parser for 008's own commands (research R2): the same vocabulary as the
 * existing runners. `--name value` flags may repeat; the flags below take no value.
 */
export class UsageError extends Error {}

const BOOLEAN = new Set(['json', 'yes', 'encrypt', 'force', 'force-overwrite', 'dry-run', 'stored', 'now', 'all']);

export interface Args {
  positional: string[];
  flags: Map<string, string[]>;
  has(name: string): boolean;
  get(name: string): string | undefined;
  all(name: string): string[];
}

/** `booleans` adds flags that take no value (009's setup, deploy and doctor have their own). */
export function parseArgs(argv: readonly string[], booleans: readonly string[] = []): Args {
  const isBoolean = (n: string) => BOOLEAN.has(n) || booleans.includes(n);
  const positional: string[] = [];
  const flags = new Map<string, string[]>();
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i]!;
    if (!x.startsWith('--')) {
      positional.push(x);
      continue;
    }
    const name = x.slice(2);
    let value = 'true';
    if (!isBoolean(name)) {
      const v = argv[++i];
      if (v === undefined) throw new UsageError(`${x} needs a value`);
      value = v;
    }
    flags.set(name, [...(flags.get(name) ?? []), value]);
  }
  return {
    positional,
    flags,
    has: (n) => flags.has(n),
    get: (n) => flags.get(n)?.at(-1),
    all: (n) => flags.get(n) ?? [],
  };
}

export function reasonOf(a: Args): string {
  const r = (a.get('reason') ?? '').trim();
  if (!r) throw new UsageError('This command needs --reason "<why>" (it is recorded in the audit trail).');
  if (r.length > 300) throw new UsageError('A reason can be at most 300 characters.');
  return r;
}

export interface CommandResult {
  /** 0 success, 1 refused, 2 usage error; 025's `contest rerun` adds 3 (published results differ) and 4 (stopped for the daily write budget). */
  code: 0 | 1 | 2 | 3 | 4;
  text: string;
  json: unknown;
}

export const ok = (text: string, json: unknown = null): CommandResult => ({ code: 0, text, json });
export const refused = (text: string, json: unknown = { error: text }): CommandResult => ({ code: 1, text, json });
