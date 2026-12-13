/** 034 T003: migration 0020 adds each period score's detail, and each result row's (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const setScore = (v: string | null) => db().prepare("UPDATE scores SET detail_json = ?1 WHERE contest_id = 'c'").bind(v).run();
const setRow = (v: string | null) => db().prepare("UPDATE result_rows SET detail_json = ?1 WHERE contest_id = 'c'").bind(v).run();

describe('migration 0020_period_detail', () => {
  beforeEach(async () => {
    await resetDb();
    await db().batch([
      db().prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'G0TST', 0, 0)"),
      db().prepare(
        "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('c', 'T', 'open', '{}', 'h', 0, 1, 2, 0, 0)",
      ),
      db().prepare(
        `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
         VALUES ('c', 'jan', 1, 1, 1, 1, 0, NULL, '{}', '[]', '{}', 'x', 'h', 0)`,
      ),
      db().prepare(
        "INSERT INTO result_rows (contest_id, revision, board, player_id, rank, callsign, grp, total, breakdown_json, bonuses_json) VALUES ('c', 1, 'jan', 1, 1, 'G0TST', NULL, 1, '{}', '[]')",
      ),
    ]);
  });

  it('adds detail_json to scores and result_rows, empty for existing rows', async () => {
    for (const table of ['scores', 'result_rows']) {
      const cols = (await db().prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()).results.map((c) => c.name);
      expect(cols).toContain('detail_json');
      expect((await db().prepare(`SELECT detail_json FROM ${table}`).first<{ detail_json: unknown }>())!.detail_json).toBeNull();
    }
  });

  it('takes valid JSON of at most 2048 characters, or nothing', async () => {
    for (const set of [setScore, setRow]) {
      await set('{"contacts":1,"bonuses":{}}');
      await set(`{"x":"${'a'.repeat(2040)}"}`);
      await set(null);
      await expect(set('{not json')).rejects.toThrow(/CHECK/);
      await expect(set(`{"x":"${'a'.repeat(2045)}"}`)).rejects.toThrow(/CHECK/);
    }
  });
});
