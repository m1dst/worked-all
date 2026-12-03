/**
 * Local site helpers for `npm run dev` and the e2e server (004 T029): a generated Wrangler config
 * that serves the SPA from static assets and runs the Worker for `/api/*`, on a local D1.
 * Generated files are git-ignored (`*.generated.jsonc`) and contain no real ids (constitution II).
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { LOCAL_DB_ID, renderConfig } from '../ops/product.js';

export { LOCAL_DB_ID } from '../ops/product.js';

export interface LocalConfig {
  file: string;
  workerName: string;
  environment: 'development' | 'test';
  devOrigins?: string[];
}

/** Renders the committed template (009 research R2) for a local site, with the all-zero database id. */
export function writeLocalConfig(c: LocalConfig): string {
  const path = resolve(c.file);
  const text = renderConfig({
    environment: c.environment,
    workerName: c.workerName,
    installationId: c.workerName,
    databaseId: LOCAL_DB_ID,
    appVersion: 'dev',
    buildId: 'local',
    ...(c.devOrigins ? { devOrigins: c.devOrigins } : {}),
  });
  writeFileSync(path, text);
  return path;
}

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

export function run(cmd: string, args: string[], env: Record<string, string> = {}): Promise<void> {
  return new Promise((ok, fail) => {
    const child = spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...env } });
    child.on('exit', (code) => (code === 0 ? ok() : fail(new Error(`${[cmd, ...args].join(' ')} exited with ${code}`))));
    child.on('error', fail);
  });
}

export function wrangler(args: string[], env: Record<string, string> = {}): Promise<void> {
  return run(process.execPath, [wranglerBin(), ...args], env);
}

export function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

export const flag = (name: string) => process.argv.includes(`--${name}`);
