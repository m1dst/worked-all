/**
 * 008 T029 (US5; SC-005): a backup of the e2e database, restored into a fresh state directory and
 * served by a second local site, gives the same leaderboards and results. Desktop project only
 * (one restore is enough). Backups go to a temporary folder outside the repository.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { wranglerBin } from '../../scripts/lib/local-site.js';
import { cli, CONFIG } from './helpers.js';

const PORT = Number(process.env.WA_E2E_PORT ?? 8788) + 10;

async function waitFor(url: string, ms: number): Promise<void> {
  const until = Date.now() + ms;
  for (;;) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* not up yet */
    }
    if (Date.now() > until) throw new Error(`${url} did not start`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

test('a restored database serves the same leaderboards', async ({ request, baseURL }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'one restore is enough');
  test.setTimeout(240_000);
  const dir = mkdtempSync(join(tmpdir(), 'wa-restore-'));
  cli('admin', ['backup', '--out', join(dir, 'backups')]);
  const file = readdirSync(join(dir, 'backups')).find((f) => f.endsWith('.sql'))!;
  const fresh = join(dir, 'state');
  const out = execAdmin(['restore', '--file', join(dir, 'backups', file)], fresh);
  expect(out).toMatch(/Restored .* and verified it/);

  let site: ChildProcess | null = null;
  try {
    site = spawn(
      process.execPath,
      [
        wranglerBin(),
        'dev',
        '-c',
        CONFIG,
        '--port',
        String(PORT),
        '--ip',
        '127.0.0.1',
        '--local',
        '--persist-to',
        fresh,
        '--show-interactive-dev-session=false',
      ],
      {
        stdio: 'ignore',
        env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
      },
    );
    const restored = `http://127.0.0.1:${PORT}`;
    await waitFor(`${restored}/api/v1/config`, 120_000);
    const status = JSON.parse(cli('admin', ['status', '--json'])) as { contests: { id: string; status: string }[] };
    const ids = status.contests.filter((c) => c.status !== 'draft').map((c) => c.id);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      for (const path of [`/api/v1/contests/${id}/boards/overall`, `/api/v1/contests/${id}/results`]) {
        const a = await request.get(`${baseURL}${path}`);
        const b = await fetch(`${restored}${path}`);
        expect(b.status, path).toBe(a.status());
        if (a.ok()) expect(await b.json(), path).toEqual(await a.json());
      }
    }
  } finally {
    site?.kill();
  }
});

/** The admin command against another state directory (the shared `cli` helper uses the e2e one). */
function execAdmin(args: string[], persistTo: string): string {
  return execFileSync(
    process.execPath,
    [join('node_modules', 'tsx', 'dist', 'cli.mjs'), join('scripts', 'admin.ts'), ...args, '--config', CONFIG, '--persist-to', persistTo, '--as', 'e2e'],
    {
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    },
  );
}
