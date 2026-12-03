/**
 * `npm run playground -- [--port <n>] [--no-open] [--rebuild]` (010 US5; contracts/cli.md): the
 * rules playground on this computer, with no Cloudflare account, sign-in or network. Drafts are
 * saved under data/private/contests/ (git-ignored). Ctrl+C stops it.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UsageError } from './admin/args.js';
import { runIfMain } from './lib/is-main.js';
import { run, viteBin } from './lib/local-site.js';
import { main as serve } from './playground/server.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

/** The newest modification time under `dir` (0 when missing). */
function newest(dir: string): number {
  if (!existsSync(dir)) return 0;
  let t = 0;
  for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const s = statSync(join(dir, f));
    if (s.isFile()) t = Math.max(t, s.mtimeMs);
  }
  return t;
}

async function build(force: boolean): Promise<void> {
  const index = join(ROOT, 'apps', 'web', 'dist', 'index.html');
  const built = existsSync(index) ? statSync(index).mtimeMs : 0;
  const sources = Math.max(newest(join(ROOT, 'apps', 'web', 'src')), newest(join(ROOT, 'packages', 'rules-engine', 'src')));
  if (!force && built > sources) return;
  console.log('Building the site…');
  await run(process.execPath, [viteBin(), 'build', '--config', join(ROOT, 'apps', 'web', 'vite.config.ts')]);
}

/** Opens the address in the default browser, without a shell. */
function openBrowser(url: string): void {
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true })
      .on('error', () => console.log(`Open ${url} in your browser.`))
      .unref();
  } catch {
    console.log(`Open ${url} in your browser.`);
  }
}

export async function main(argv: string[]): Promise<number> {
  const server = await serve(argv, { build, open: openBrowser });
  await new Promise<void>((done) => {
    const stop = () => server.close(() => done());
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
  return 0;
}

runIfMain(import.meta.url, main, (e) => e instanceof UsageError);
