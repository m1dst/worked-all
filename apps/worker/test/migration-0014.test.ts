/** Migration 0014: credits as a WITHOUT ROWID table keyed (contest, player, board, key); 1 row written per credit. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;

const credit = (player: number, board: string, key: string) =>
  db()
    .prepare(
      "INSERT INTO credits (contest_id, board, player_id, key, fingerprint, qso_at, call, points, dims_json) VALUES ('c1', ?2, ?1, ?3, 'f', 0, 'G0TST', 1, '{}')",
    )
    .bind(player, board, key);

describe('migration 0014_credits_without_rowid', () => {
  beforeEach(async () => {
    await resetDb();
    await db()
      .prepare(
        "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('c1', 'C', 'open', '{}', 'h', 0, 1, 2, 0, 0)",
      )
      .run();
    await db()
      .prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (1, 'G0TST', 'active', 0, 0), (2, 'M0TST', 'active', 0, 0)")
      .run();
  });

  it('is a WITHOUT ROWID table keyed (contest_id, player_id, board, key), with no other index', async () => {
    const sql = (await db().prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'credits'").first<{ sql: string }>())!.sql;
    expect(sql).toMatch(/WITHOUT ROWID/);
    const pk = (await db().prepare('PRAGMA table_info(credits)').all<{ name: string; pk: number }>()).results
      .filter((c) => c.pk > 0)
      .sort((a, b) => a.pk - b.pk);
    expect(pk.map((c) => c.name)).toEqual(['contest_id', 'player_id', 'board', 'key']);
    const indexes = (await db().prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'credits' AND sql IS NOT NULL").all()).results;
    expect(indexes).toEqual([]);
  });

  it('writes one row per credit, and keeps the key unique', async () => {
    const r = await credit(1, 'overall', 'k1').run();
    expect(r.meta.rows_written).toBe(1);
    await credit(2, 'overall', 'k1').run();
    await credit(1, 'jan', 'k1').run();
    await expect(credit(1, 'overall', 'k1').run()).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
  });

  it('finds an entrant’s credits in a contest through the key, without scanning other entrants', async () => {
    for (let i = 0; i < 5; i++) await credit(2, 'overall', `k${i}`).run();
    await credit(1, 'overall', 'k1').run();
    const plan = (await db().prepare("EXPLAIN QUERY PLAN SELECT * FROM credits WHERE contest_id = 'c1' AND player_id = 1").all<{ detail: string }>()).results;
    expect(plan.map((p) => p.detail).join(' ')).toMatch(/SEARCH credits USING PRIMARY KEY \(contest_id=\? AND player_id=\?\)/);
  });
});

/** Every query the site runs on credits, as written in the source: none scans the whole table. */
const QUERIES: Record<string, string> = {
  'my scores (routes/scoring.ts)':
    'SELECT contest_id, board, key FROM credits WHERE player_id = 1 AND contest_id IN (SELECT value FROM json_each(\'["c1"]\')) ORDER BY contest_id, board, key',
  'activity (public/activity.ts)':
    "SELECT c.dims_json FROM credits c JOIN contacts k ON k.player_id = c.player_id AND k.fingerprint = c.fingerprint WHERE c.contest_id = 'c1' AND c.board = 'overall' AND c.player_id = 1 AND k.first_import_id = 'i' AND c.key NOT LIKE '#%' ORDER BY c.qso_at DESC, c.key LIMIT 5",
  'bingo card (public/bingo.ts)':
    "SELECT c.call FROM credits c LEFT JOIN contacts k ON k.player_id = c.player_id AND k.fingerprint = c.fingerprint WHERE c.contest_id = 'c1' AND c.board = 'overall' AND c.player_id = 1",
  'entrant progress (public/entrant.ts)': "SELECT dims_json FROM credits WHERE contest_id = 'c1' AND board = 'overall' AND player_id = 1 AND key NOT LIKE '#%'",
  'what to work next (public/entrant.ts)':
    "SELECT json_extract(c.dims_json, '$.entity') AS e, COUNT(DISTINCT c.player_id) AS n FROM credits c JOIN entries en ON en.contest_id = c.contest_id AND en.player_id = c.player_id AND en.status = 'active' WHERE c.contest_id = 'c1' AND c.board = 'overall' AND c.key NOT LIKE '#%' GROUP BY e",
  'contacts filter (scoring/contacts.ts)':
    "SELECT c.fingerprint FROM contacts c WHERE c.player_id = 1 AND EXISTS (SELECT 1 FROM credits k WHERE k.contest_id = 'c1' AND k.player_id = c.player_id AND k.fingerprint = c.fingerprint)",
  'rebuild (scoring/rebuild.ts)': "SELECT player_id, board, key FROM credits WHERE contest_id = 'c1'",
  'rescore delete (scoring/rescore-scan.ts)': "DELETE FROM credits WHERE contest_id = 'c1' AND player_id = 1",
  'new credits, several (scoring/store.ts)':
    "SELECT c.contest_id AS id, COUNT(*) AS n FROM credits c JOIN contacts k ON k.player_id = c.player_id AND k.fingerprint = c.fingerprint WHERE c.contest_id IN (SELECT json_extract(value, '$.c') FROM json_each('[{\"c\":\"c1\",\"b\":\"overall\"}]')) AND c.player_id = 1 AND k.first_import_id = 'i' AND c.key NOT LIKE '#%' AND (c.contest_id || '|' || c.board) IN (SELECT json_extract(value, '$.c') || '|' || json_extract(value, '$.b') FROM json_each('[{\"c\":\"c1\",\"b\":\"overall\"}]')) GROUP BY c.contest_id",
  'new credits (scoring/store.ts)':
    "SELECT COUNT(*) AS n FROM credits c JOIN contacts k ON k.player_id = c.player_id AND k.fingerprint = c.fingerprint WHERE c.contest_id = 'c1' AND c.board = 'overall' AND c.player_id = 1 AND k.first_import_id = 'i' AND c.key NOT LIKE '#%'",
  'winners delete (scoring/winners.ts)':
    "DELETE FROM credits WHERE contest_id = 'c1' AND player_id = 1 AND (board || '|' || key) IN (SELECT json_extract(value, '$.b') || '|' || json_extract(value, '$.k') FROM json_each('[]'))",
  'winners read (scoring/winners.ts)': "SELECT board, key FROM credits WHERE contest_id = 'c1' AND player_id = 1",
  'secret bonuses (scripts/admin/secrets.ts)':
    "SELECT DISTINCT k.fingerprint, k.player_id, p.callsign FROM credits k JOIN players p ON p.id = k.player_id WHERE k.contest_id = 'c1' AND k.multiplier_label LIKE '%ecret bonus ×%' ORDER BY k.qso_at, k.fingerprint",
};

describe('credits queries after 0014', () => {
  beforeEach(() => resetDb());
  it.each(Object.entries(QUERIES))('%s uses the key', async (_name, sql) => {
    const plan = (await db().prepare(`EXPLAIN QUERY PLAN ${sql}`).all<{ detail: string }>()).results.map((p) => p.detail);
    // Each reaches credits through its key, starting with the contest, and nothing scans the table.
    expect(plan.some((d) => /^SEARCH (credits|c|k) (EXISTS )?USING PRIMARY KEY \(contest_id=\?/.test(d))).toBe(true);
    expect(plan.filter((d) => /^SCAN (credits|c|k)\b/.test(d))).toEqual([]);
  });
});
