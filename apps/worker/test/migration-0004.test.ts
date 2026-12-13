/** 006 T003: migration 0004 creates the public-site tables and keeps earlier job rows (data-model.md). */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

const db = () => env.DB;
const cols = async (table: string) => (await db().prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()).results.map((c) => c.name);

describe('migration 0004_public', () => {
  it('creates every table and index in the data model', async () => {
    const names = (await db().prepare("SELECT name FROM sqlite_master WHERE type IN ('table','index')").all<{ name: string }>()).results.map((r) => r.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'contest_versions',
        'site_versions',
        'public_cache',
        'rank_snapshots',
        'activity',
        'activity_contest',
        'activity_at',
        'archive_schemes',
        'archive_tables',
        'archive_rows',
      ]),
    );
    expect(names).not.toContain('job_state_new');
  });

  it('the public cache holds only a key, a version, the JSON and a time', async () => {
    expect(await cols('public_cache')).toEqual(['key', 'version', 'json', 'created_at']);
    // 031 (migration 0021) adds the credit's key, never served publicly.
    expect(await cols('activity')).toEqual(['id', 'contest_id', 'player_id', 'at', 'label', 'key']);
  });

  it('archived rows go with their scheme', async () => {
    await db().batch([
      db().prepare("INSERT INTO archive_schemes (id, title, year, imported_at, imported_by, reason) VALUES ('wac-2015', 'T', 2015, 0, 'organiser:t', 'r')"),
      db().prepare("INSERT INTO archive_tables (scheme_id, position, title, columns_json) VALUES ('wac-2015', 0, 'Overall', '[]')"),
      db().prepare(
        "INSERT INTO archive_rows (scheme_id, table_position, row, place, callsign, score, extra_json) VALUES ('wac-2015', 0, 0, 1, 'G0ZAA', '10', '[]')",
      ),
    ]);
    await db().prepare("DELETE FROM archive_schemes WHERE id = 'wac-2015'").run();
    expect(await db().prepare('SELECT COUNT(*) AS n FROM archive_rows').first()).toEqual({ n: 0 });
    expect(await db().prepare('SELECT COUNT(*) AS n FROM archive_tables').first()).toEqual({ n: 0 });
  });

  it("job_state accepts 'snapshot' and keeps the rows written before 0004", async () => {
    const [m1, m2, m3, m4, ...later] = env.TEST_MIGRATIONS;
    const all = await db()
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'")
      .all<{ name: string }>();
    await db().batch([db().prepare('PRAGMA foreign_keys = OFF'), ...all.results.reverse().map((t) => db().prepare(`DROP TABLE IF EXISTS "${t.name}"`))]);
    for (const q of [...m1!.queries, ...m2!.queries, ...m3!.queries]) await db().prepare(q).run();
    await db().prepare("UPDATE job_state SET next_run_at = 42, last_status = 'ok' WHERE job = 'scoring'").run();
    await expect(db().prepare("INSERT INTO job_state (job) VALUES ('snapshot')").run()).rejects.toThrow(/CHECK/);
    for (const q of m4!.queries) await db().prepare(q).run();
    expect(await db().prepare("SELECT job, next_run_at, last_status FROM job_state WHERE job = 'scoring'").first()).toEqual({
      job: 'scoring',
      next_run_at: 42,
      last_status: 'ok',
    });
    expect(await db().prepare("SELECT job FROM job_state WHERE job = 'snapshot'").first()).toEqual({ job: 'snapshot' });
    // Restore the later migrations for the tests that follow.
    for (const m of later) for (const q of m.queries) await db().prepare(q).run();
  });
});
