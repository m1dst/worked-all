/**
 * `npm run launch-check -- [--contest <id>] [--local] [--json] [--at <ISO>]` (013 US1;
 * contracts/cli.md): is an installation ready for the season's first day? Read only. Against a real
 * Cloudflare account it is an owner-approved step (docs/LAUNCH.md); in development use `--local`.
 */
import { kitInstalled } from './lib/kit-present.js';
import { runIfMain } from './lib/is-main.js';

export async function main(argv: string[]): Promise<number> {
  if (!kitInstalled()) {
    console.log("✗ radio-kit isn't installed\n    fix: see docs/INSTALL.md#radio-kit-access, then npm ci");
    return 1;
  }
  const { launchCheck } = await import('./ops/launch-checks.js');
  const { nodeContext, nodeGh } = await import('./ops/node-context.js');
  const { listBackups } = await import('./admin/files.js');
  const { BACKUP_DIR } = await import('./admin.js');
  return launchCheck(nodeContext({ interactive: false }), argv, { gh: nodeGh(), backups: () => listBackups(BACKUP_DIR) });
}

runIfMain(import.meta.url, main);
