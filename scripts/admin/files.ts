/**
 * Where 008's commands may write files (FR-023, constitution II and VII): only to paths version
 * control ignores, or outside any repository. Node only.
 */
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { BackupSeen } from './status.js';

const run = promisify(execFile);

/** The nearest existing directory at or above `path` (git needs one to run in). */
function existingDir(path: string): string {
  let d = resolve(path);
  while (!existsSync(d)) {
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return d;
}

/**
 * True when nothing written at `path` could be committed: git ignores it, or it is outside every
 * repository. A path inside a repository that git doesn't ignore is refused.
 */
export async function isPrivatePath(path: string): Promise<boolean> {
  const abs = resolve(path);
  const cwd = existingDir(dirname(abs));
  try {
    await run('git', ['rev-parse', '--show-toplevel'], { cwd });
  } catch {
    return true; // not inside a repository
  }
  try {
    await run('git', ['check-ignore', '-q', '--no-index', abs], { cwd });
    return true;
  } catch {
    return false;
  }
}

/** Backup manifests in `dir` (newest last); unreadable files are skipped. */
export function listBackups(dir: string): BackupSeen[] {
  if (!existsSync(dir)) return [];
  const out: BackupSeen[] = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.manifest.json')) continue;
    try {
      const m = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Partial<BackupSeen>;
      if (m.file && m.createdAt && m.environment && m.database)
        out.push({ file: m.file, createdAt: m.createdAt, environment: m.environment, database: m.database });
    } catch {
      // not a manifest we wrote
    }
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
