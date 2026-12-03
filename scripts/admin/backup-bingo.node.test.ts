/**
 * 011 T027: a backup of a local database holding a seeded Bingo contest and its cards restores into
 * a fresh database with the seeds and cards identical (the seed is personal to no one, but losing it
 * would make every card unverifiable). Synthetic rows only; every file goes to a temporary folder.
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
const root = mkdtempSync(join(tmpdir(), 'wa-backup-bingo-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const NOW = Date.UTC(2027, 5, 1, 12) / 1000;
const SEED = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
const FINGERPRINT = 'ab'.repeat(32);
const CARD = ['A', 'R', 'Z', 'F', 'H', 'N', 'W', 'D', 'T', '7', 'U', '9', 'FREE', 'M', 'X', 'C', '2', 'I', 'J', '8', 'B', 'V', 'E', 'P', 'S'];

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
      seeds: (await db.prepare('SELECT * FROM contest_seeds ORDER BY contest_id').all()).results,
      cards: (await db.prepare('SELECT * FROM bingo_cards ORDER BY contest_id, player_id').all()).results,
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

describe('backup and restore keep Bingo seeds and cards', () => {
  it('restores them identically into a fresh database', async () => {
    const source = await migrated('source');
    const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo: source });
    try {
      await db.batch([
        db.prepare(
          "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('bingo-2027', 'Bingo', 'open', '{}', 'h', 0, 1, 2, 0, 0)",
        ),
        db.prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'G0TST', 0, 0), (2, 'M0KYB', 0, 0)"),
        db
          .prepare("INSERT INTO contest_seeds (contest_id, seed, members, fingerprint, created_at) VALUES ('bingo-2027', ?1, ?2, ?3, 5)")
          .bind(SEED, JSON.stringify([...CARD.filter((t) => t !== 'FREE'), 'G', 'K'].sort()), FINGERPRINT),
        db.prepare("INSERT INTO bingo_cards (contest_id, player_id, callsign, targets) VALUES ('bingo-2027', 1, 'G0TST', ?1)").bind(JSON.stringify(CARD)),
        db
          .prepare("INSERT INTO bingo_cards (contest_id, player_id, callsign, targets) VALUES ('bingo-2027', 2, 'M0KYB', ?1)")
          .bind(JSON.stringify([...CARD].reverse())),
      ]);
    } finally {
      await dispose();
    }
    const before = await rows(source);
    expect(before.seeds).toHaveLength(1);
    expect(before.cards).toHaveLength(2);

    const b = await runBackupCommand('backup', ctx(source), ['--out', join(root, 'backups')]);
    expect(b.code, b.text).toBe(0);
    const file = (b.json as { file: string }).file;
    const target = await migrated('fresh');
    const r = await runBackupCommand('restore', ctx(target), ['--file', file]);
    expect(r.code, r.text).toBe(0);
    expect(await rows(target)).toEqual(before);
  }, 240_000);
});
