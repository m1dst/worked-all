/**
 * 008 T028 (SC-008; FR-023; constitution II and VII): 008's commands write files only where git
 * can't commit them. Run in a throwaway git repository, with real git.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wranglerRunner } from '@sdarc/radio-kit/ops';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nodeFiles } from '../admin.js';
import { BACKUP_DIR, runBackupCommand } from './backup.js';
import { contestNew, DEFAULT_DIR } from './contest-new.js';
import type { AdminContext } from './context.js';
import { isPrivatePath } from './files.js';

const repo = mkdtempSync(join(tmpdir(), 'wa-private-'));
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
afterAll(() => rmSync(repo, { recursive: true, force: true }));

const noContests = { prepare: () => ({ bind: () => ({ first: async () => null }) }) } as unknown as D1Database;
const ctx: AdminContext = { db: noContests, now: 0, actor: 'organiser:test', environment: 'local', database: 'x', files: nodeFiles, readFile: async () => '' };

describe('no personal data or club data in version control', () => {
  beforeAll(() => {
    git('init', '-q');
    writeFileSync(join(repo, '.gitignore'), 'data/private/\n');
    git('add', '.gitignore');
    git('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '-m', 'init');
  });

  it("this repository's default folders are ignored by git", async () => {
    expect(await isPrivatePath(`${DEFAULT_DIR}/wae-2028.json`)).toBe(true);
    expect(await isPrivatePath(`${BACKUP_DIR}/x.sql`)).toBe(true);
    expect(await isPrivatePath('contests/presets/x.json')).toBe(false);
    expect(await isPrivatePath(join(tmpdir(), 'outside-any-repo', 'x.sql'))).toBe(true);
  });

  it('contest new refuses a tracked path and writes an ignored one; git status stays clean', async () => {
    const tracked = join(repo, 'contests', 'wae-2028.json');
    const refused = await contestNew(ctx, ['--from', 'wae-2027', '--id', 'wae-2028', '--out', tracked]);
    expect(refused.code).toBe(1);
    const ok = await contestNew(ctx, ['--from', 'wae-2027', '--id', 'wae-2028', '--out', join(repo, 'data', 'private', 'contests', 'wae-2028.json')]);
    expect(ok.code, ok.text).toBe(0);
    expect(git('status', '--porcelain')).toBe('');
  });

  it('backup refuses a tracked folder and writes into an ignored one; git status stays clean', async () => {
    const state = join(repo, 'data', 'private', 'state');
    mkdirSync(state, { recursive: true });
    const r = await wranglerRunner(['d1', 'migrations', 'apply', 'worked-all-test', '--local', '--persist-to', state, '-c', 'apps/worker/wrangler.test.jsonc']);
    expect(r.code, r.stderr).toBe(0);
    const c = {
      now: 0,
      environment: 'local' as const,
      database: 'worked-all-test',
      configPath: 'apps/worker/wrangler.test.jsonc',
      persistTo: join(state, 'v3'),
      files: nodeFiles,
      yes: true,
    };
    expect((await runBackupCommand('backup', c, ['--out', join(repo, 'backups')])).code).toBe(1);
    const ok = await runBackupCommand('backup', c, ['--out', join(repo, 'data', 'private', 'backups')]);
    expect(ok.code, ok.text).toBe(0);
    expect(git('status', '--porcelain')).toBe('');
  });
});

describe('023: no secrets file is ever tracked (ADR-0024, FR-016)', () => {
  it('git tracks no *.secrets.json, and no JSON file in the secret-bonuses format, outside synthetic test fixtures', async () => {
    const { readFileSync } = await import('node:fs');
    const tracked = execFileSync('git', ['ls-files', '-z', '--', '*.json'], { encoding: 'utf8' }).split('\0').filter(Boolean);
    const allowed = (f: string) => f.includes('/__fixtures__/') || /^packages\/[^/]+\/test\//.test(f);
    const secretFormat = /"format"\s*:\s*"worked-all\/secret-bonuses@1"/;
    const offenders = tracked.filter((f) => !allowed(f) && (/\.secrets\.json$/.test(f) || secretFormat.test(readFileSync(f, 'utf8'))));
    expect(tracked.length).toBeGreaterThan(50);
    expect(offenders).toEqual([]);
  });
});
