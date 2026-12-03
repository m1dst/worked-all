/**
 * `npm run check:portability` (009 FR-014; research R10): tracked files carry no account or
 * database ids, installation addresses, tokens, secrets or membership data, and no generated or
 * private file is tracked. Findings show `path:line rule excerpt`, with values redacted.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatFinding, scanFiles, trackedFiles } from '@sdarc/radio-kit/ops';
import { runIfMain } from '../lib/is-main.js';
import { REPO_ROOT } from './product.js';
import { PORTABILITY } from './rules.js';

export async function main(argv: string[] = [], root = REPO_ROOT, log = console.log, err = console.error): Promise<number> {
  if (argv.length) {
    err(`✗ This check takes no arguments (got ${argv.join(' ')}).`);
    return 2;
  }
  const tracked = trackedFiles(root);
  const findings = scanFiles(
    tracked,
    (p) => {
      try {
        return readFileSync(join(root, p), 'utf8');
      } catch {
        return null;
      }
    },
    PORTABILITY,
  );
  for (const f of findings) err(`✗ ${formatFinding(f)}`);
  if (findings.length) {
    err(`\n${findings.length} portability problem(s). Installation values belong in git-ignored generated files, the manifest or secrets (docs/INSTALL.md).`);
    return 1;
  }
  log(`✓ ${tracked.length} tracked files carry no installation identifiers, addresses or credentials`);
  return 0;
}

runIfMain(import.meta.url, main);
