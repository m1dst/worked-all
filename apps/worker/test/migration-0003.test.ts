/** 005 T008: migration 0003 creates the scoring tables, keeps 003's job rows and matches the kit's imports tables (data-model.md). */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import kitSchema from '../../../node_modules/@sdarc/radio-kit/test/schema.sql?raw';

const db = () => env.DB;

async function player(callsign: string): Promise<number> {
  await db().prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', 0, 0)").bind(callsign).run();
  return (await db().prepare('SELECT id FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number }>())!.id;
}
async function contest(id = 'wae-2027') {
  await db()
    .prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES (?1, 'T', 'open', '{}', 'h', 0, 1, 2, 0, 0)",
    )
    .bind(id)
    .run();
}
const cols = async (table: string) => (await db().prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()).results.map((c) => c.name);
const normalise = (sql: string) =>
  sql
    .replace(/--[^\n]*/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([(),])\s*/g, '$1')
    .trim()
    .replace(/;$/, '');

describe('migration 0003_scoring', () => {
  it('creates every table and index in the data model', async () => {
    const names = (await db().prepare("SELECT name FROM sqlite_master WHERE type IN ('table','index')").all<{ name: string }>()).results.map((r) => r.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'imports',
        'import_batches',
        'import_finishes',
        'idx_imports_player',
        'contacts',
        'contacts_player_time',
        'contact_exclusions',
        'credits', // credits_player: dropped by 0014
        'scores',
        'scores_board',
        'scoring_jobs',
        'scoring_jobs_one_active',
        'scoring_jobs_status',
        'rescore_scans',
        'usage_daily',
        'job_state',
      ]),
    );
    expect(names).not.toContain('job_state_new');
  });

  it('contacts hold minimal fields only: no comment, name, QTH, address, email or raw log', async () => {
    const c = await cols('contacts');
    for (const banned of [/comment/i, /name/i, /qth/i, /addr/i, /email/i, /adif/i, /notes/i, /raw/i])
      expect(c.filter((x) => banned.test(x) && x !== 'sat_name')).toEqual([]);
    expect(c).toEqual(
      expect.arrayContaining(['fingerprint', 'station_call', 'station_source', 'worked_call', 'qso_at', 'band', 'mode', 'custom_json', 'hand_entered']),
    );
  });

  it('a contact is stored once per entrant fingerprint', async () => {
    const id = await player('G4OED');
    const ins = () =>
      db()
        .prepare(
          "INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at) VALUES (?1, 'fp', 'G4OED', 'assumed', 'DL1AB', 1, '20m', 'CW', 0, 0)",
        )
        .bind(id)
        .run();
    await ins();
    await expect(ins()).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
    await expect(
      db()
        .prepare(
          "INSERT INTO contacts (player_id, fingerprint, station_call, station_source, worked_call, qso_at, band, mode, created_at, updated_at) VALUES (?1, 'fp2', 'G4OED', 'guess', 'DL1AB', 1, '20m', 'CW', 0, 0)",
        )
        .bind(id)
        .run(),
    ).rejects.toThrow(/CHECK/);
  });

  it('credits are keyed by contest, entrant, board and key (reordered by 0014)', async () => {
    const pk = (await db().prepare('PRAGMA table_info(credits)').all<{ name: string; pk: number }>()).results
      .filter((c) => c.pk > 0)
      .sort((a, b) => a.pk - b.pk);
    expect(pk.map((c) => c.name)).toEqual(['contest_id', 'player_id', 'board', 'key']);
    expect(await cols('scores')).toEqual(expect.arrayContaining(['versions_json', 'engine_version', 'rules_hash', 'breakdown_json']));
  });

  it('scoring_jobs: one active job per contest and entrant; cause and status are checked', async () => {
    await contest();
    const id = await player('M1DST');
    const job = (cause: string, status: string) =>
      db()
        .prepare('INSERT INTO scoring_jobs (contest_id, player_id, cause, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, 0)')
        .bind('wae-2027', id, cause, status)
        .run();
    await job('replace', 'done');
    await job('country', 'pending');
    await expect(job('list', 'running')).rejects.toThrow(/UNIQUE/);
    await job('list', 'done');
    await expect(job('whim', 'done')).rejects.toThrow(/CHECK/);
    await expect(job('list', 'paused')).rejects.toThrow(/CHECK/);
  });

  it("job_state accepts 'scoring' and keeps the rows written before 0003", async () => {
    const [m1, m2, m3, ...later] = env.TEST_MIGRATIONS;
    const all = await db()
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'")
      .all<{ name: string }>();
    await db().batch([db().prepare('PRAGMA foreign_keys = OFF'), ...all.results.reverse().map((t) => db().prepare(`DROP TABLE IF EXISTS "${t.name}"`))]);
    for (const q of [...m1!.queries, ...m2!.queries]) await db().prepare(q).run();
    await db().prepare("UPDATE job_state SET next_run_at = 42, last_status = 'ok', cursor = 'c' WHERE job = 'country-check'").run();
    await expect(db().prepare("INSERT INTO job_state (job) VALUES ('scoring')").run()).rejects.toThrow(/CHECK/);
    for (const q of m3!.queries) await db().prepare(q).run();
    expect(await db().prepare("SELECT job, next_run_at, last_status, cursor FROM job_state WHERE job = 'country-check'").first()).toEqual({
      job: 'country-check',
      next_run_at: 42,
      last_status: 'ok',
      cursor: 'c',
    });
    expect(await db().prepare("SELECT job FROM job_state WHERE job = 'scoring'").first()).toEqual({ job: 'scoring' });
    await expect(db().prepare("INSERT INTO job_state (job) VALUES ('other')").run()).rejects.toThrow(/CHECK/);
    // Restore the later migrations for the tests that follow.
    for (const m of later) for (const q of m.queries) await db().prepare(q).run();
  });

  it("imports and import_batches match radio-kit's test schema", async () => {
    for (const table of ['imports', 'import_batches']) {
      const kit = new RegExp(`CREATE TABLE ${table} \\([\\s\\S]*?\\n\\);`).exec(kitSchema)?.[0];
      expect(kit, table).toBeTruthy();
      const ours = (await db().prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1").bind(table).first<{ sql: string }>())!.sql;
      expect(normalise(ours)).toBe(normalise(kit!));
    }
  });

  it('foreign keys hold', async () => {
    const id = await player('G4OED');
    await expect(
      db()
        .prepare("INSERT INTO contact_exclusions (player_id, contest_id, fingerprint, created_at, import_id) VALUES (?1, 'nope', 'fp', 0, NULL)")
        .bind(id)
        .run(),
    ).rejects.toThrow(/FOREIGN KEY/);
    expect((await db().prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  });
});
