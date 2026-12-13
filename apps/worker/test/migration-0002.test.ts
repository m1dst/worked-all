/** 004 T024: migration 0002 creates the entrant tables and keeps 003's rescore requests (data-model.md). */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

const db = () => env.DB;
const T = 1_800_000_000;

async function player(callsign: string): Promise<number> {
  await db().prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', ?2, ?2)").bind(callsign, T).run();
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

describe('migration 0002_entrants', () => {
  it('creates every table, index and trigger in the data model', async () => {
    const rows = await db().prepare("SELECT type, name FROM sqlite_master WHERE type IN ('table','index','trigger')").all<{ type: string; name: string }>();
    const names = rows.results.map((r) => r.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'players',
        'player_aliases',
        'credentials',
        'sessions',
        'registration_allowlist',
        'rate_limits',
        'settings',
        'alias_requests',
        'contests',
        'entries',
        'declaration_changes',
        'rescore_requests',
        'uq_live_access_key',
        'idx_credentials_player',
        'idx_sessions_player',
        'idx_sessions_expiry',
        'idx_aliases_player',
        'alias_requests_one_open',
        'entries_player',
        'entries_contest_status',
        'rescore_requests_pending',
        'declaration_changes_no_update',
        'declaration_changes_no_delete',
      ]),
    );
    expect(names).not.toContain('rescore_requests_new');
  });

  it('players hold a callsign and status only: no names or other personal columns', async () => {
    const cols = (await db().prepare('PRAGMA table_info(players)').all<{ name: string }>()).results.map((c) => c.name);
    // 029 adds wrapped_choice: a display preference (public, private or none), not personal data.
    expect(cols).toEqual(['id', 'callsign', 'status', 'created_at', 'updated_at', 'wrapped_choice']);
  });

  it('allows one live access key per player', async () => {
    const id = await player('G4OED');
    const key = (v: string, revoked: number | null) =>
      db()
        .prepare("INSERT INTO credentials (player_id, kind, verifier, created_at, revoked_at) VALUES (?1, 'access_key', ?2, 0, ?3)")
        .bind(id, v, revoked)
        .run();
    await key('sha256:a', 5);
    await key('sha256:b', null);
    await expect(key('sha256:c', null)).rejects.toThrow(/UNIQUE/);
  });

  it('rescore_requests accepts entrant requests and kept the rows written before 0002', async () => {
    // Re-run both migrations on a clean schema, with a 003 request written in between.
    const [m1, m2, ...later] = env.TEST_MIGRATIONS;
    const all = await db()
      .prepare("SELECT type, name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'")
      .all<{ name: string }>();
    await db().batch([db().prepare('PRAGMA foreign_keys = OFF'), ...all.results.reverse().map((t) => db().prepare(`DROP TABLE IF EXISTS "${t.name}"`))]);
    for (const q of m1!.queries) await db().prepare(q).run();
    await db()
      .prepare("INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES ('wae-2027', 'list', '{\"list\":\"members\"}', 7)")
      .run();
    await expect(
      db().prepare("INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES ('x', 'entrant', '{}', 1)").run(),
    ).rejects.toThrow(/CHECK/);
    for (const q of m2!.queries) await db().prepare(q).run();
    expect((await db().prepare('SELECT contest_id, kind, detail_json, created_at FROM rescore_requests').all()).results).toEqual([
      { contest_id: 'wae-2027', kind: 'list', detail_json: '{"list":"members"}', created_at: 7 },
    ]);
    await db()
      .prepare(
        'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'wae-2027\', \'entrant\', \'{"player":1,"cause":"alias"}\', 8)',
      )
      .run();
    await expect(db().prepare("INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES ('x', 'other', '{}', 1)").run()).rejects.toThrow(
      /CHECK/,
    );
    // Restore the later migrations for the tests that follow.
    for (const m of later) for (const q of m.queries) await db().prepare(q).run();
  });

  it('declaration_changes is append-only', async () => {
    await db()
      .prepare("INSERT INTO declaration_changes (contest_id, player_id, declaration, new_value, at, actor) VALUES ('c', 1, 'power', '10W', 1, 'entrant')")
      .run();
    await expect(db().prepare("UPDATE declaration_changes SET new_value = '50W'").run()).rejects.toThrow(/append-only/);
    await expect(db().prepare('DELETE FROM declaration_changes').run()).rejects.toThrow(/append-only/);
  });

  it('entries reject unknown status, entered_by and withdrawn_by, and lower-case or long groups', async () => {
    await contest();
    const id = await player('M1DST');
    const entry = (status: string, by: string, withdrawnBy: string | null, grp: string | null) =>
      db()
        .prepare(
          'INSERT OR REPLACE INTO entries (contest_id, player_id, status, grp, entered_at, entered_by, withdrawn_by, updated_at) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, 0)',
        )
        .bind('wae-2027', id, status, grp, by, withdrawnBy)
        .run();
    await entry('active', 'entrant', null, 'ANDOVER');
    await expect(entry('pending', 'entrant', null, null)).rejects.toThrow(/CHECK/);
    await expect(entry('active', 'robot', null, null)).rejects.toThrow(/CHECK/);
    await expect(entry('withdrawn', 'entrant', 'cat', null)).rejects.toThrow(/CHECK/);
    await expect(entry('active', 'entrant', null, 'andover')).rejects.toThrow(/CHECK/);
    await expect(entry('active', 'entrant', null, 'X'.repeat(41))).rejects.toThrow(/CHECK/);
  });

  it('foreign keys hold', async () => {
    await contest();
    const id = await player('M1DST');
    await db()
      .prepare("INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES ('wae-2027', ?1, 'active', 0, 'entrant', 0)")
      .bind(id)
      .run();
    expect((await db().prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
    await expect(
      db()
        .prepare("INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES ('nope', ?1, 'active', 0, 'entrant', 0)")
        .bind(id)
        .run(),
    ).rejects.toThrow(/FOREIGN KEY/);
  });
});
