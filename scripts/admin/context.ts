/**
 * What 008's own commands get from the CLI (Node) or from the tests (workerd): the database, the
 * time, the organiser, prompts, and file access. Commands never touch `process` or `node:fs`
 * directly, so the same code runs in both.
 */
export interface AdminFiles {
  exists(path: string): boolean;
  /** True when a file written at `path` can't be committed (scripts/admin/files.ts). */
  isPrivate(path: string): Promise<boolean>;
  write(path: string, text: string): Promise<void>;
  /** A shipped preset's text (`contests/presets/<id>.json`), or null. */
  readPreset(id: string): Promise<string | null>;
  /** Every file under a path (a file, or a folder's files), for `--logs`. */
  list(path: string): Promise<string[]>;
  readBytes(path: string): Promise<Uint8Array>;
}

export interface AdminContext {
  db: D1Database;
  now: number;
  /** The organiser's name, recorded as `organiser:<name>`. */
  actor: string;
  environment: 'local' | 'remote';
  /** The database's name, for confirmations. */
  database: string;
  readFile(path: string): Promise<string>;
  /** 033: a file's bytes (the Year on the Air music). */
  readBytes?(path: string): Promise<Uint8Array>;
  files?: AdminFiles;
  /** Yes/no question; absent with `--yes` or when nobody can answer. */
  confirm?(question: string): Promise<boolean>;
  /** Typed answer (a contest id or database name); absent with `--yes`. */
  ask?(question: string): Promise<string>;
  /** Progress lines while a long command runs. */
  progress?(line: string): void;
  fetch?: typeof fetch;
  /** 032: a Worker secret for this one command, from the shell's environment or asked for hidden; never printed. */
  secret?(name: string): Promise<string | null>;
}

/** The refusal for a path version control doesn't ignore (FR-023). */
export const notPrivate = (path: string) =>
  `${path} is inside the repository and not ignored by git, so it could be committed. Use a folder under data/private/ (git-ignored) or one outside the repository.`;
