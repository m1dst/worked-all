/**
 * 040 T008: migration 0026 adds `player_identity` (backfilled from the players) and `account_notices`,
 * and adds no rows to existing tables (specs/040-primary-callsign-switch/data-model.md, research R6).
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const T = 1_800_000_000;

async function player(callsign: string): Promise<number> {
  await db().prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', ?2, ?2)").bind(callsign, T).run();
  return (await db().prepare('SELECT id FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number }>())!.id;
}
async function contest(id: string, status: string) {
  await db()
    .prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES (?1, 'T', ?2, '{}', 'h', 0, 1, 2, 0, 0)",
    )
    .bind(id, status)
    .run();
}

/** Re-runs 0026 on the current data, as a deploy does: its tables are dropped first. */
async function rerun0026() {
  const m = env.TEST_MIGRATIONS.find((x) => x.name.startsWith('0026_'));
  expect(m, 'migration 0026 is listed').toBeTruthy();
  await db().batch([db().prepare('DROP TABLE IF EXISTS account_notices'), db().prepare('DROP TABLE IF EXISTS player_identity')]);
  for (const q of m!.queries) await db().prepare(q).run();
}

describe('migration 0026_primary_callsign', () => {
  beforeEach(() => resetDb(env.DB));

  it('backfills player_identity: one row per player, fingerprint_callsign = callsign, never switched', async () => {
    const a = await player('2E0WHQ');
    const b = await player('M0TST');
    await rerun0026();
    expect((await db().prepare('SELECT player_id, fingerprint_callsign, primary_changed_at FROM player_identity ORDER BY player_id').all()).results).toEqual([
      { player_id: a, fingerprint_callsign: '2E0WHQ', primary_changed_at: null },
      { player_id: b, fingerprint_callsign: 'M0TST', primary_changed_at: null },
    ]);
  });

  it('player_identity checks the callsign length and goes with the player', async () => {
    const a = await player('2E0WHQ');
    await db().prepare('DELETE FROM player_identity').run();
    const put = (call: string) => db().prepare('INSERT INTO player_identity (player_id, fingerprint_callsign) VALUES (?1, ?2)').bind(a, call).run();
    await expect(put('AB')).rejects.toThrow(/CHECK/);
    await expect(put('A'.repeat(21))).rejects.toThrow(/CHECK/);
    await put('2E0WHQ');
    await db().batch([db().prepare('PRAGMA foreign_keys = ON'), db().prepare('DELETE FROM players WHERE id = ?1').bind(a)]);
    expect((await db().prepare('SELECT COUNT(*) AS n FROM player_identity').first<{ n: number }>())!.n).toBe(0);
  });

  it("account_notices admits only 'primary-switched', a reason of 1 to 300 characters and detail_json up to 200", async () => {
    const a = await player('2E0WHQ');
    const put = (kind: string, reason: string, detail = '{"from":"2E0WHQ","to":"M9WHQ"}') =>
      db()
        .prepare('INSERT OR REPLACE INTO account_notices (player_id, kind, detail_json, reason, at) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(a, kind, detail, reason, T)
        .run();
    await expect(put('primary-switched', 'Licence upgrade')).resolves.toBeTruthy();
    await expect(put('other', 'Licence upgrade')).rejects.toThrow(/CHECK/);
    await expect(put('primary-switched', '')).rejects.toThrow(/CHECK/);
    await expect(put('primary-switched', 'x'.repeat(301))).rejects.toThrow(/CHECK/);
    await expect(put('primary-switched', 'x'.repeat(300))).resolves.toBeTruthy();
    await expect(put('primary-switched', 'ok', `{"from":"${'x'.repeat(200)}"}`)).rejects.toThrow(/CHECK/);
  });

  it('adds no rows to existing tables, so a restore of an older backup verifies (the scheduled run queues the re-score)', async () => {
    await contest('c-open', 'open');
    await rerun0026();
    expect((await db().prepare('SELECT COUNT(*) AS n FROM rescore_requests').first<{ n: number }>())!.n).toBe(0);
    expect((await db().prepare('SELECT COUNT(*) AS n FROM changelog_entries').first<{ n: number }>())!.n).toBe(0);
  });
});
