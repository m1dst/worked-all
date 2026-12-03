/**
 * `npm run check:kit-link -- [--base <sha>]` (009 FR-016): once the owner adopts a radio-kit tag
 * (`github:m1dst/radio-kit#vX.Y.Z`), a change may not switch back to a local `file:` link.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileAtRevision, resolveBase } from '@sdarc/radio-kit/ops';
import { parseArgs } from '../admin/args.js';
import { runIfMain } from '../lib/is-main.js';
import { REPO_ROOT } from './product.js';
import { kitDependency, kitLinkProblem } from './rules.js';

export async function main(argv: string[] = [], root = REPO_ROOT, log = console.log, err = console.error): Promise<number> {
  const args = parseArgs(argv);
  const head = readFileSync(join(root, 'package.json'), 'utf8');
  const base = resolveBase(args.get('base') || undefined, root);
  const problem = kitLinkProblem(base ? fileAtRevision(base, 'package.json', root) : null, head);
  if (problem) {
    err(`✗ ${problem}`);
    return 1;
  }
  log(`✓ radio-kit dependency: ${kitDependency(head) ?? '(none)'}${base ? '' : ' (no base to compare)'}`);
  return 0;
}

runIfMain(import.meta.url, main);
