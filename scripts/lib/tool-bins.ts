/**
 * Paths to the local tools' entry files. Kept apart from local-site.ts, which loads radio-kit:
 * Playwright test files import these, and since Worked All installs the tagged kit into
 * node_modules (LAUNCH step 7), Node won't load the kit's TypeScript from there in a test runner
 * (radio-kit ADR-0002). Nothing here may import radio-kit.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** The package's own directory (its `bin` files aren't always in `exports`). */
function packageDir(name: string): string {
  return dirname(createRequire(import.meta.url).resolve(`${name}/package.json`));
}

export function wranglerBin(): string {
  return join(packageDir('wrangler'), 'bin', 'wrangler.js');
}

export function viteBin(): string {
  return join(packageDir('vite'), 'bin', 'vite.js');
}
