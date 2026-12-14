/**
 * Starts the full stack for end-to-end tests (004 T029): a production build of the SPA, a fresh
 * isolated local D1 with the migrations applied and a club name seeded, and `wrangler dev` serving
 * assets and API on one origin.
 *   tsx scripts/e2e-server.ts [--port 8788] [--no-build]
 * A stand-in for the QRZ Logbook API (032, tests/e2e/qrz-stand-in.ts) listens on port + 1000, and the
 * Worker is pointed at it with QRZ_API_URL, which it honours only for requests to this machine.
 * The organiser CLI reaches this database with:
 *   npm run entrants -- <command> --config wrangler.e2e.generated.jsonc --persist-to .wrangler/e2e-state-<port>
 */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { startQrzStandIn } from '../tests/e2e/qrz-stand-in.js';
import { arg, flag, run, viteBin, wrangler, wranglerBin, writeLocalConfig } from './lib/local-site.js';

async function main(): Promise<void> {
  const port = Number(arg('port', '8788'));
  const state = resolve('.wrangler', `e2e-state-${port}`);
  const config = writeLocalConfig({ file: 'wrangler.e2e.generated.jsonc', workerName: 'worked-all-e2e', environment: 'test' });
  if (!flag('no-build')) await run(process.execPath, [viteBin(), 'build', '--config', resolve('apps/web/vite.config.ts')]);
  rmSync(state, { recursive: true, force: true });
  await wrangler(['d1', 'migrations', 'apply', 'DB', '-c', config, '--local', '--persist-to', state], { CI: 'true' });
  await wrangler([
    'd1',
    'execute',
    'DB',
    '-c',
    config,
    '--local',
    '--persist-to',
    state,
    '--command',
    `INSERT INTO settings (key, value_json, updated_at) VALUES ('club.name', '"Test Club"', 0)`,
  ]);
  const qrzPort = port + 1000;
  const standIn = await startQrzStandIn(qrzPort);
  const child = spawn(
    process.execPath,
    [
      wranglerBin(),
      'dev',
      '-c',
      config,
      '--port',
      String(port),
      '--ip',
      '127.0.0.1',
      '--local',
      '--persist-to',
      state,
      '--var',
      `QRZ_API_URL:http://127.0.0.1:${qrzPort}/api`,
      '--show-interactive-dev-session=false',
    ],
    { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
  );
  const stop = () => {
    child.kill();
    standIn.close();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('exit', stop);
  await new Promise((r) => child.on('exit', r));
  standIn.close();
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
