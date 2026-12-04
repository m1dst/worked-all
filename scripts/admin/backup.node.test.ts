/**
 * 008 T024 (US5; FR-017–FR-020, SC-005, SC-006): `admin backup` and `admin restore` with Worked
 * All's settings, on real local databases migrated with Wrangler. Synthetic rows only; every file
 * goes to a temporary folder outside the repository.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openD1, wranglerRunner, type WranglerRunner } from '@sdarc/radio-kit/ops';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { nodeFiles } from '../admin.js';
import { runBackupCommand, UNENCRYPTED_WARNING, warningFor, type BackupContext } from './backup.js';

const CONFIG = 'apps/worker/wrangler.test.jsonc';
const DB = 'worked-all-test';
const root = mkdtempSync(join(tmpdir(), 'wa-backup-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const NOW = Date.UTC(2027, 5, 1, 12) / 1000;
const PASS = 'a club passphrase 2027';

async function migrated(name: string): Promise<string> {
  const dir = join(root, name);
  const r = await wranglerRunner(['d1', 'migrations', 'apply', DB, '--local', '--persist-to', dir, '-c', CONFIG]);
  if (r.code !== 0) throw new Error(r.stderr || r.stdout);
  return join(dir, 'v3');
}

async function seed(persistTo: string, players: number) {
  const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo });
  try {
    await db.batch([
      db.prepare(
        "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('wae-2027', 'WAE', 'open', '{}', 'h', 0, 1, 2, 0, 0)",
      ),
      ...Array.from({ length: players }, (_, i) =>
        db.prepare('INSERT INTO players (id, callsign, created_at, updated_at) VALUES (?1, ?2, 0, 0)').bind(i + 1, `G${i}TST`),
      ),
      db.prepare(
        "INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at) VALUES (1, 'f1', 'G0TST', 'station_callsign', 'DL1ABC', 5, '20m', 'SSB', 0, 0)",
      ),
      db
        .prepare(
          "INSERT INTO country_file_versions (id, marker, source_url, retrieved_at, sha256, entity_count, prefix_count, exact_count, compiled_json) VALUES ('2027-01-01', 'm', 'u', 0, 'h', 1, 1, 1, ?1)",
        )
        .bind(JSON.stringify({ big: 'x'.repeat(400_000) })),
    ]);
  } finally {
    await dispose();
  }
}

async function count(persistTo: string, table: string) {
  const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo });
  try {
    return (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
  } finally {
    await dispose();
  }
}

const ctx = (persistTo: string, over: Partial<BackupContext> = {}): BackupContext => ({
  now: NOW,
  environment: 'local',
  database: DB,
  configPath: CONFIG,
  persistTo,
  files: nodeFiles,
  yes: false,
  actor: 'organiser:test',
  backupDir: join(root, 'pre-restore'),
  ...over,
});

describe('admin backup and restore', () => {
  let source = '';
  let plainFile = '';
  let sealedFile = '';
  const out = join(root, 'backups');

  beforeAll(async () => {
    source = await migrated('source');
    await seed(source, 3);
  }, 180_000);

  it('backup writes a worked-all-local-…sql and a worked-all-backup/1 manifest', async () => {
    const r = await runBackupCommand('backup', ctx(source), ['--out', out]);
    expect(r.code, r.text).toBe(0);
    plainFile = (r.json as { file: string }).file;
    expect(plainFile).toMatch(/worked-all-local-worked-all-test-20270601T120000Z\.sql$/);
    const m = JSON.parse(readFileSync(plainFile.replace(/\.sql$/, '.manifest.json'), 'utf8'));
    expect(m).toMatchObject({ format: 'worked-all-backup/1', product: 'worked-all', environment: 'local', database: DB, encrypted: false });
    expect(m.rowCounts).toMatchObject({ players: 3, contests: 1, contacts: 1, country_file_versions: 1 });
    expect(m.migrations).toEqual(
      readdirSync('migrations')
        .filter((f) => f.endsWith('.sql'))
        .sort(),
    );
    expect(r.text).not.toContain(UNENCRYPTED_WARNING); // local
  });

  it('015: records backup.taken in the audit log, with no path, so status sees it without the backups folder', async () => {
    const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo: source });
    try {
      const rows = (await db.prepare("SELECT at, actor, target, reason, detail_json FROM audit_log WHERE action = 'backup.taken'").all()).results;
      expect(rows).toEqual([{ at: NOW, actor: 'organiser:test', target: DB, reason: null, detail_json: '{"encrypted":false}' }]);
    } finally {
      await dispose();
    }
  });

  it('refuses an --out inside the repository that git does not ignore', async () => {
    const r = await runBackupCommand('backup', ctx(source), ['--out', 'scripts/admin/not-ignored']);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/not ignored by git/);
    expect(existsSync('scripts/admin/not-ignored')).toBe(false);
  });

  it('--encrypt asks twice and leaves only the .wabak and its manifest', async () => {
    const dir = join(root, 'sealed');
    const asked: string[] = [];
    const r = await runBackupCommand('backup', ctx(source, { askSecret: async (q) => (asked.push(q), PASS) }), ['--out', dir, '--encrypt']);
    expect(r.code, r.text).toBe(0);
    expect(asked).toHaveLength(2);
    sealedFile = (r.json as { file: string }).file;
    expect(readdirSync(dir).sort()).toEqual([
      'worked-all-local-worked-all-test-20270601T120000Z.manifest.json',
      'worked-all-local-worked-all-test-20270601T120000Z.wabak',
    ]);
    expect(readFileSync(sealedFile).subarray(0, 6).toString()).toBe('WABAK1');
    const mismatch = await runBackupCommand('backup', ctx(source, { askSecret: async (q) => (q.includes('again') ? 'something else!' : PASS) }), [
      '--out',
      join(root, 'x'),
      '--encrypt',
    ]);
    expect(mismatch.text).toMatch(/didn.t match/);
    expect(existsSync(join(root, 'x'))).toBe(false);
  });

  it('without --encrypt, a backup of the live database warns about personal data; a local one does not', () => {
    expect(warningFor('remote', false)).toBe(UNENCRYPTED_WARNING);
    expect(warningFor('remote', true)).toBeNull();
    expect(warningFor('local', false)).toBeNull();
    expect(UNENCRYPTED_WARNING).toMatch(/not encrypted.*personal data.*--encrypt/);
  });

  it('restore into a fresh database: counts match (SC-005)', async () => {
    const target = await migrated('fresh-1');
    const empty = join(root, 'empty-state', 'v3');
    for (const t of [empty]) {
      const r = await runBackupCommand('restore', ctx(t, { actor: 'organiser:test' }), ['--file', plainFile]);
      expect(r.code, r.text).toBe(0);
      expect(r.text).toMatch(/Restored worked-all-test \(local\) from .* and verified it\./);
      expect(await count(t, 'players')).toBe(3);
      expect(await count(t, 'country_file_versions')).toBe(1);
    }
    // Into a migrated but empty database, too.
    const r = await runBackupCommand('restore', ctx(target), ['--file', plainFile]);
    expect(r.code, r.text).toBe(0);
    const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo: target });
    try {
      expect(await db.prepare("SELECT action, target FROM audit_log WHERE action = 'backup.restore'").first()).toEqual({
        action: 'backup.restore',
        target: DB,
      });
      expect((await db.prepare('SELECT length(compiled_json) AS n FROM country_file_versions').first<{ n: number }>())!.n).toBeGreaterThan(400_000);
    } finally {
      await dispose();
    }
  });

  it('refuses the populated database, then replaces it with --force-overwrite and the typed name, after a pre-restore backup', async () => {
    const target = await migrated('populated');
    await seed(target, 7);
    const refusedR = await runBackupCommand('restore', ctx(target), ['--file', plainFile]);
    expect(refusedR.code).toBe(1);
    expect(refusedR.text).toMatch(/already holds data/);
    const wrongName = await runBackupCommand('restore', ctx(target, { ask: async () => 'worked-all' }), ['--file', plainFile, '--force-overwrite']);
    expect(wrongName.text).toMatch(/isn't worked-all-test/);
    expect(await count(target, 'players')).toBe(7);
    const r = await runBackupCommand('restore', ctx(target), ['--file', plainFile, '--force-overwrite', '--confirm', DB]);
    expect(r.code, r.text).toBe(0);
    expect(r.text).toMatch(/What it held before is in .*prerestore\.sql/);
    expect(await count(target, 'players')).toBe(3);
  });

  it('a wrong passphrase or a damaged file changes nothing', async () => {
    const target = await migrated('guarded');
    await seed(target, 5);
    const r = await runBackupCommand('restore', ctx(target, { askSecret: async () => 'not the passphrase' }), [
      '--file',
      sealedFile,
      '--force-overwrite',
      '--confirm',
      DB,
    ]);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/wrong passphrase/);
    expect(await count(target, 'players')).toBe(5);
    const ok = await runBackupCommand('restore', ctx(target, { askSecret: async () => PASS }), ['--file', sealedFile, '--force-overwrite', '--confirm', DB]);
    expect(ok.code, ok.text).toBe(0);
    expect(await count(target, 'players')).toBe(3);
  });

  it('a failed restore prints the pre-restore backup and the command to put it back', async () => {
    const target = await migrated('failing');
    await seed(target, 6);
    const failing: WranglerRunner = async (args) => (args.includes('apply') ? { code: 1, stdout: '', stderr: 'network down' } : wranglerRunner(args));
    const r = await runBackupCommand('restore', ctx(target, { wrangler: failing }), ['--file', plainFile, '--force-overwrite', '--confirm', DB]);
    expect(r.code).toBe(1);
    expect(r.text).toMatch(/failed while applying migrations: .*network down/);
    expect(r.text).toMatch(/may be incomplete/);
    expect(r.text).toMatch(/npm run admin -- restore --file ".*prerestore\.sql" --force-overwrite --confirm worked-all-test/);
  });

  it('--dry-run verifies and classifies, changing nothing', async () => {
    const r = await runBackupCommand('restore', ctx(source), ['--file', plainFile, '--dry-run']);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(/Dry run: .*checksum matches\.\nworked-all-test \(local\) is not empty/);
  });
});
