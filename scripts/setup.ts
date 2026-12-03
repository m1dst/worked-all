/**
 * `npm run setup -- [options]` (009 US1; contracts/cli.md): installs a club's Worked All in its
 * own Cloudflare account, in twelve idempotent steps. Safe to run again. See docs/INSTALL.md.
 *
 * Interactive by default; `--yes` takes defaults and never asks. Secret values (Turnstile, the
 * members sheet, invited clubs' sheets) come from the environment or a hidden prompt, never from
 * the command line.
 */
import { kitMissingExit } from './lib/kit-present.js';
import { runIfMain } from './lib/is-main.js';

export async function main(argv: string[]): Promise<number> {
  const missing = kitMissingExit();
  if (missing) return missing;
  const { setup } = await import('./ops/setup-steps.js');
  const { nodeContext } = await import('./ops/node-context.js');
  return setup(nodeContext({ interactive: !argv.includes('--yes') && Boolean(process.stdin.isTTY) }), argv);
}

runIfMain(import.meta.url, main);
