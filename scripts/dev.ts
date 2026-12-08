/**
 * Local development (004 T029): renders `wrangler.dev.generated.jsonc`, applies the migrations to the
 * local D1, seeds a club name, then runs `wrangler dev` (API + built assets, :8787) and Vite (:5173,
 * proxying /api to the Worker).
 *   npm run dev [-- --setup-only] [-- --no-vite]
 * The organiser CLIs reach this database with `--config wrangler.dev.generated.jsonc`.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { flag, viteBin, wrangler, wranglerBin, writeLocalConfig } from './lib/local-site.js';

async function main(): Promise<void> {
  const config = writeLocalConfig({
    file: 'wrangler.dev.generated.jsonc',
    workerName: 'worked-all-dev',
    environment: 'development',
    devOrigins: ['http://localhost:5173', 'http://127.0.0.1:5173'],
  });
  if (!existsSync('apps/web/dist/index.html')) {
    mkdirSync('apps/web/dist', { recursive: true });
    writeFileSync(
      'apps/web/dist/index.html',
      '<!doctype html><title>Worked All</title><p>Run the Vite dev server (http://localhost:5173) or build the site.</p>\n',
    );
  }
  await wrangler(['d1', 'migrations', 'apply', 'DB', '-c', config, '--local'], { CI: 'true' });
  await wrangler([
    'd1',
    'execute',
    'DB',
    '-c',
    config,
    '--local',
    '--command',
    `INSERT INTO settings (key, value_json, updated_at) VALUES ('club.name', '"Test Club"', 0) ON CONFLICT (key) DO NOTHING`,
  ]);
  if (flag('setup-only')) {
    console.log(`Local database ready. CLI: npm run entrants -- <command> --config ${config}`);
    return;
  }
  const children = [
    spawn(process.execPath, [wranglerBin(), 'dev', '-c', config, '--port', '8787', '--local', '--show-interactive-dev-session=false'], { stdio: 'inherit' }),
  ];
  if (!flag('no-vite')) children.push(spawn(process.execPath, [viteBin(), '--config', resolve('apps/web/vite.config.ts')], { stdio: 'inherit' }));
  const stop = () => children.forEach((c) => c.kill());
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await Promise.all(children.map((c) => new Promise((r) => c.on('exit', r))));
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
