/**
 * `npm run check:rollback-note -- --base <sha>` (009 FR-011; research R10): a pull request that
 * changes migrations, scripts, workflows or the config template says how to roll back. The
 * description comes from `PR_BODY`.
 */
import { changedFiles, resolveBase, rollbackNoteProblems } from '@sdarc/radio-kit/ops';
import { parseArgs } from '../admin/args.js';
import { runIfMain } from '../lib/is-main.js';
import { REPO_ROOT } from './product.js';
import { ROLLBACK_WATCHED } from './rules.js';

export async function main(
  argv: string[] = [],
  root = REPO_ROOT,
  env: NodeJS.ProcessEnv = process.env,
  log = console.log,
  err = console.error,
): Promise<number> {
  const args = parseArgs(argv);
  const baseArg = args.get('base') || env.ROLLBACK_BASE;
  const base = resolveBase(baseArg, root);
  if (!base) {
    err(`✗ Can't resolve the base revision ${baseArg ?? '(none given: pass --base <sha>)'}; check out full history (fetch-depth: 0).`);
    return 1;
  }
  const changed = changedFiles(base, root).map((c) => c.path);
  const problems = rollbackNoteProblems({ changed, body: env.PR_BODY ?? '', watched: ROLLBACK_WATCHED });
  if (problems.length) {
    for (const p of problems) err(`✗ ${p}`);
    err('  Say how to undo it: a revert, a forward fix, or the database bookmark restore (docs/CI.md#rollback-notes).');
    return 1;
  }
  const n = changed.filter((p) => ROLLBACK_WATCHED.some((r) => r.test(p))).length;
  log(n ? `✓ Rollback note present for ${n} watched change(s)` : '✓ No watched paths changed; no rollback note needed');
  return 0;
}

runIfMain(import.meta.url, main);
