/**
 * `npm run watch -- [--summary] [--print] [--local | --ci] [--json]` (015; contracts/watch-cli.md):
 * the season watch. The scheduled workflow (.github/workflows/watch.yml) runs it with --ci; by hand,
 * use --print (nothing is sent) or --local (the development database, print only).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { UsageError } from './admin/args.js';
import { cliNow, TestClockRefused } from './lib/clock.js';
import { runIfMain } from './lib/is-main.js';
import { kitInstalled } from './lib/kit-present.js';
import { parseWatchArgs, type WatchOptions } from './watch/run.js';

const LOCAL_CONFIG = 'wrangler.dev.generated.jsonc';

export async function main(argv: string[] = process.argv.slice(2), env: NodeJS.ProcessEnv = process.env): Promise<number> {
  let o: WatchOptions;
  let now: number;
  try {
    o = parseWatchArgs(argv);
    now = cliNow(env, !o.local);
    if (!o.print && !o.local && (!env.GITHUB_TOKEN || !env.GITHUB_REPOSITORY))
      throw new UsageError('Sending needs GITHUB_TOKEN and GITHUB_REPOSITORY (the scheduled workflow sets both). By hand, add --print.');
  } catch (e) {
    if (e instanceof UsageError || e instanceof TestClockRefused) {
      console.error(e.message);
      return 2;
    }
    throw e;
  }
  if (!kitInstalled()) {
    console.error("radio-kit isn't installed: see docs/INSTALL.md#radio-kit-access, then npm ci");
    return 1;
  }

  const { nodeContext } = await import('./ops/node-context.js');
  const { runWatch } = await import('./watch/run.js');
  const { githubTracker } = await import('./watch/github.js');
  const c = nodeContext({ interactive: false });
  let open: () => Promise<{ db: D1Database; dispose(): Promise<void> }>;
  if (o.local) {
    const config = o.config ?? join(c.root, LOCAL_CONFIG);
    if (!existsSync(config)) {
      console.error('No local database: run npm run dev -- --setup-only first.');
      return 1;
    }
    const { openD1 } = await import('@sdarc/radio-kit/ops');
    // --persist-to names the state folder, as for npm run admin (Wrangler keeps D1 under v3/).
    open = o.persistTo ? () => openD1({ configPath: config, binding: 'DB', remote: false, persistTo: join(o.persistTo!, 'v3') }) : () => c.openLocalDb!(config);
  } else {
    const { openInstallationDb, watchTarget } = await import('./watch/remote.js');
    let target: ReturnType<typeof watchTarget>;
    try {
      target = watchTarget(c, o.ci);
    } catch (e) {
      if (e instanceof UsageError) {
        console.error(e.message);
        return 2;
      }
      throw e;
    }
    open = () => openInstallationDb(c, target);
  }
  const send = !o.print && !o.local;
  const { listBackups } = await import('./admin/files.js');
  const { BACKUP_DIR } = await import('./admin.js');
  const r = await runWatch(o, {
    open,
    tracker: send ? githubTracker({ repository: env.GITHUB_REPOSITORY!, token: env.GITHUB_TOKEN! }) : null,
    now,
    environment: o.local ? 'local' : 'remote',
    // The scheduled run has no backups folder: backups come from the audit log (research R5).
    backups: async () => (o.ci ? [] : listBackups(BACKUP_DIR)),
    out: (line) => console.log(line),
    keepalive: o.ci && send,
  });
  if (o.json) console.log(JSON.stringify(r.result, null, 2));
  return r.code;
}

runIfMain(import.meta.url, (argv) => main(argv));
