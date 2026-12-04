/**
 * `npm run check:workflows` (009 FR-012, FR-013, FR-015; SC-004; 015): the CI, Deploy and Season watch workflows pin
 * their actions, grant least permissions, never deploy for a fork, read Cloudflare secrets only in
 * the deploy job, and reach radio-kit only through its token secret.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runIfMain } from '../lib/is-main.js';
import { REPO_ROOT } from './product.js';
import { workflowProblems } from './workflow-rules.js';

export async function main(argv: string[] = [], root = REPO_ROOT, log = console.log, err = console.error): Promise<number> {
  if (argv.length) {
    err(`✗ This check takes no arguments (got ${argv.join(' ')}).`);
    return 2;
  }
  const read = (f: string) => readFileSync(join(root, '.github', 'workflows', f), 'utf8');
  const problems = workflowProblems({ ci: read('ci.yml'), deploy: read('deploy.yml'), watch: read('watch.yml') });
  for (const p of problems) err(`✗ ${p}`);
  if (problems.length) return 1;
  log('✓ Workflows: actions pinned, least permissions, no deploy from forks, secrets only where needed');
  return 0;
}

runIfMain(import.meta.url, main);
