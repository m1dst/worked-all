/**
 * `npm run doctor -- [--local] [--json]` (009 US4; contracts/cli.md): read-only diagnostics of the
 * toolchain, the local site, the Cloudflare installation, the live site and the Free-plan use. Each
 * problem comes with the command that fixes it. Never prints a secret value.
 */
import { kitInstalled } from './lib/kit-present.js';
import { runIfMain } from './lib/is-main.js';

export async function main(argv: string[]): Promise<number> {
  if (!kitInstalled()) {
    console.log("Toolchain\n  ✗ radio-kit: isn't installed\n      fix: see docs/INSTALL.md#radio-kit-access, then npm ci");
    return 1;
  }
  const { doctor } = await import('./ops/doctor-checks.js');
  const { nodeContext } = await import('./ops/node-context.js');
  return doctor(nodeContext({ interactive: false }), argv);
}

runIfMain(import.meta.url, main);
