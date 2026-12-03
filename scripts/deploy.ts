/**
 * `npm run deploy -- [--installation-id <id>] [--ci] [--dry-run] [--skip-smoke]` (009 US2;
 * contracts/cli.md): updates an installation without questions. Records the database's
 * point-in-time bookmark first, applies new migrations, builds, publishes and smoke-checks; on a
 * failure it prints how to roll back. `--dry-run` needs no Cloudflare account. See docs/INSTALL.md.
 */
import { kitMissingExit } from './lib/kit-present.js';
import { runIfMain } from './lib/is-main.js';

export async function main(argv: string[]): Promise<number> {
  const missing = kitMissingExit();
  if (missing) return missing;
  const { deploy } = await import('./ops/deploy-steps.js');
  const { nodeContext } = await import('./ops/node-context.js');
  return deploy(nodeContext({ interactive: false }), argv);
}

runIfMain(import.meta.url, main);
