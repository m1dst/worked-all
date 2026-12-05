/**
 * 023 T033 (ADR-0024): a backup of a local database holding a contest's secret bonuses restores them
 * into a fresh database identically, past the 0010 triggers (losing them would leave the contest's
 * bonuses unscorable and its fingerprints unverifiable). Synthetic rows only; temporary folders.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openD1, wranglerRunner } from '@sdarc/radio-kit/ops';
import { afterAll, describe, expect, it } from 'vitest';
import { nodeFiles } from '../admin.js';
import { runBackupCommand, type BackupContext } from './backup.js';

const CONFIG = 'apps/worker/wrangler.test.jsonc';
const DB = 'worked-all-test';
const root = mkdtempSync(join(tmpdir(), 'wa-backup-secrets-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const NOW = Date.UTC(2027, 5, 1, 12) / 1000;
const SALT = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
const FP_JAN = 'ab'.repeat(32);
const FP_FEB = 'cd'.repeat(32);
const RULES = JSON.stringify([{ when: { hour: { eq: 9 } }, times: 2, label: 'Nine', description: '09:00 UTC' }]);

async function migrated(name: string): Promise<string> {
  const dir = join(root, name);
  const r = await wranglerRunner(['d1', 'migrations', 'apply', DB, '--local', '--persist-to', dir, '-c', CONFIG]);
  if (r.code !== 0) throw new Error(r.stderr || r.stdout);
  return join(dir, 'v3');
}

async function rows(persistTo: string) {
  const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo });
  try {
    return {
      secrets: (await db.prepare('SELECT * FROM contest_secrets ORDER BY contest_id, scope').all()).results,
    };
  } finally {
    await dispose();
  }
}

const ctx = (persistTo: string): BackupContext => ({
  now: NOW,
  environment: 'local',
  database: DB,
  configPath: CONFIG,
  persistTo,
  files: nodeFiles,
  yes: false,
  actor: 'organiser:test',
  backupDir: join(root, 'pre-restore'),
});

describe('backup and restore keep secret bonuses', () => {
  it('restores them identically into a fresh database', async () => {
    const source = await migrated('source');
    const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo: source });
    const rules = JSON.stringify({
      secretBonuses: {
        multipliers: [2, 3],
        commitments: [
          { scope: 'jan', fingerprint: FP_JAN },
          { scope: 'feb', fingerprint: FP_FEB },
        ],
      },
    });
    try {
      await db.batch([
        db
          .prepare(
            "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('secret-2027', 'Secret', 'open', ?1, 'h', 0, 1, 2, 0, 0)",
          )
          .bind(rules),
        db
          .prepare("INSERT INTO contest_secrets (contest_id, scope, salt, rules_json, fingerprint, stored_at) VALUES ('secret-2027', 'jan', ?1, ?2, ?3, 5)")
          .bind(SALT, RULES, FP_JAN),
        db
          .prepare("INSERT INTO contest_secrets (contest_id, scope, salt, rules_json, fingerprint, stored_at) VALUES ('secret-2027', 'feb', ?1, ?2, ?3, 5)")
          .bind(SALT, RULES, FP_FEB),
      ]);
    } finally {
      await dispose();
    }
    const before = await rows(source);
    expect(before.secrets).toHaveLength(2);

    const b = await runBackupCommand('backup', ctx(source), ['--out', join(root, 'backups')]);
    expect(b.code, b.text).toBe(0);
    const file = (b.json as { file: string }).file;
    const target = await migrated('fresh');
    const r = await runBackupCommand('restore', ctx(target), ['--file', file]);
    expect(r.code, r.text).toBe(0);
    expect(await rows(target)).toEqual(before);
  }, 240_000);
});
