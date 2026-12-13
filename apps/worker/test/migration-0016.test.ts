/** 028 T017: migration 0016 adds the entrant's home country to their entry (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const set = (v: string | null) => db().prepare("UPDATE entries SET home_entity = ?1 WHERE contest_id = 'c' AND player_id = 1").bind(v).run();

describe('migration 0016_entry_home_entity', () => {
  beforeEach(async () => {
    await resetDb();
    await db().batch([
      db().prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'G0TST', 0, 0)"),
      db().prepare(
        "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('c', 'T', 'open', '{}', 'h', 0, 1, 2, 0, 0)",
      ),
      db().prepare("INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES ('c', 1, 'active', 0, 'entrant', 0)"),
    ]);
  });

  it('adds home_entity, empty for existing entries', async () => {
    const cols = (await db().prepare('PRAGMA table_info(entries)').all<{ name: string }>()).results.map((c) => c.name);
    expect(cols).toContain('home_entity');
    expect((await db().prepare('SELECT home_entity FROM entries').first<{ home_entity: unknown }>())!.home_entity).toBeNull();
  });

  it('takes an entity id of 1 to 12 characters, or nothing', async () => {
    await set('GM/s');
    await set(null);
    await set('x'.repeat(12));
    await expect(set('')).rejects.toThrow(/CHECK/);
    await expect(set('x'.repeat(13))).rejects.toThrow(/CHECK/);
  });
});
