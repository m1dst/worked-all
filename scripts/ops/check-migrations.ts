/**
 * `npm run check:migrations -- [--base <sha>]` (009 FR-011; research R10): naming, destructive
 * statements in new files, forward-only since the base, and a fresh apply with a foreign-key
 * check. `--base` defaults to `MIGRATIONS_BASE`.
 */
import { migrationProblems } from '@sdarc/radio-kit/ops';
import { parseArgs } from '../admin/args.js';
import { runIfMain } from '../lib/is-main.js';
import { REPO_ROOT } from './product.js';
import { reviewedMigrations } from './rules.js';

export async function main(argv: string[] = [], root = REPO_ROOT, log = console.log, err = console.error): Promise<number> {
  const args = parseArgs(argv);
  const base = args.get('base') || process.env.MIGRATIONS_BASE || undefined;
  const problems = await migrationProblems({
    dir: 'migrations',
    cwd: root,
    ...(base ? { base } : {}),
    reviewed: reviewedMigrations(root),
    note: (m) => log(`! ${m}`),
  });
  for (const p of problems) err(`✗ ${p}`);
  if (problems.length) return 1;
  log(`✓ Migrations valid${base ? ` and forward-only since ${base.slice(0, 12)}` : ''}; applied to a fresh database with no foreign-key problems`);
  return 0;
}

runIfMain(import.meta.url, main);
