/** 025 T002: migration 0012 creates contest_reruns and rerun_entrants with their checks (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;

const cols = async (t: string) => (await db().prepare(`PRAGMA table_info(${t})`).all<{ name: string }>()).results.map((c) => c.name);

describe('migration 0012_reruns', () => {
  beforeEach(async () => {
    await resetDb();
    await db().batch([
      db().prepare(
        "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('c1', 'C', 'judging', '{}', 'h', 0, 1, 2, 0, 0)",
      ),
      db().prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (1, 'G0TST', 'active', 0, 0)"),
    ]);
  });

  it('creates both tables', async () => {
    expect(await cols('contest_reruns')).toEqual(['contest_id', 'note', 'first_imported_at', 'last_imported_at']);
    expect(await cols('rerun_entrants')).toEqual(['contest_id', 'player_id', 'created_player', 'import_id', 'contacts', 'complete', 'imported_at']);
  });

  it('keeps the note between 1 and 300 characters', async () => {
    const note = (n: string) =>
      db().prepare("INSERT INTO contest_reruns (contest_id, note, first_imported_at, last_imported_at) VALUES ('c1', ?1, 0, 0)").bind(n);
    await expect(note('').run()).rejects.toThrow(/CHECK/);
    await expect(note('x'.repeat(301)).run()).rejects.toThrow(/CHECK/);
    await note('x'.repeat(300)).run();
  });

  it('checks the flags, keys one row per contest and player, and goes with the player', async () => {
    const row = (created: number, complete: number) =>
      db()
        .prepare("INSERT INTO rerun_entrants (contest_id, player_id, created_player, import_id, complete, imported_at) VALUES ('c1', 1, ?1, 'i', ?2, 0)")
        .bind(created, complete);
    await expect(row(2, 0).run()).rejects.toThrow(/CHECK/);
    await expect(row(1, 2).run()).rejects.toThrow(/CHECK/);
    await row(1, 0).run();
    await expect(row(0, 1).run()).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
    expect((await db().prepare('SELECT contacts FROM rerun_entrants').first<{ contacts: number }>())?.contacts).toBe(0);
    await db().prepare('PRAGMA foreign_keys = ON').run();
    await db().prepare('DELETE FROM players WHERE id = 1').run();
    expect((await db().prepare('SELECT count(*) AS n FROM rerun_entrants').first<{ n: number }>())?.n).toBe(0);
  });
});
