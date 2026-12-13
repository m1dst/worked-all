/** 007 T003: migration 0005 creates the results tables and keeps earlier exclusions (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const cols = async (table: string) => (await db().prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()).results.map((c) => c.name);

async function seed() {
  await db().batch([
    db().prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('c1', 'C', 'judging', '{}', 'h', 0, 1, 2, 0, 0)",
    ),
    db().prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'G4AAA', 0, 0)"),
  ]);
}

const adj = (over: Record<string, unknown> = {}) => {
  const r = { kind: 'points', board: 'overall', fingerprint: null, amount: 5, public_reason: 'r', private_note: null, phase: 'judging', ...over };
  return db()
    .prepare(
      `INSERT INTO adjustments (contest_id, player_id, kind, board, fingerprint, amount, public_reason, private_note, phase, made_by, made_at)
       VALUES ('c1', 1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, 'organiser:t', 0)`,
    )
    .bind(r.kind, r.board, r.fingerprint, r.amount, r.public_reason, r.private_note, r.phase)
    .run();
};

describe('migration 0005_results', () => {
  beforeEach(async () => {
    await resetDb();
    await seed();
  });

  it('creates every table and index in the data model', async () => {
    const names = (await db().prepare("SELECT name FROM sqlite_master WHERE type IN ('table','index')").all<{ name: string }>()).results.map((r) => r.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'adjustments',
        'adjustments_contest',
        'result_revisions',
        'result_rows',
        'award_results',
        'certificates',
        'certificates_entrant',
      ]),
    );
    expect(await cols('contact_exclusions')).toContain('adjustment_id');
    expect(await cols('adjustments')).toEqual([
      'id',
      'contest_id',
      'player_id',
      'kind',
      'board',
      'fingerprint',
      'amount',
      'public_reason',
      'private_note',
      'phase',
      'published_in',
      'made_by',
      'made_at',
      'undone_by',
      'undone_at',
      'undo_reason',
    ]);
  });

  it('adjustments enforce their kinds and limits', async () => {
    await adj();
    await adj({ kind: 'disallow', board: null, fingerprint: 'f1', amount: null });
    await adj({ kind: 'disqualify', board: null, amount: null });
    for (const bad of [
      { kind: 'bonus' },
      { board: null },
      { kind: 'disallow', board: null, amount: null },
      { kind: 'points', fingerprint: 'f1' },
      { public_reason: '' },
      { public_reason: 'x'.repeat(201) },
      { private_note: 'x'.repeat(501) },
      { phase: 'later' },
      { amount: 0 },
      { amount: 100001 },
    ])
      await expect(adj(bad), JSON.stringify(bad)).rejects.toThrow(/CHECK/);
  });

  it('revisions, award rows and certificates enforce their limits', async () => {
    const rev = (n: number) =>
      db()
        .prepare(
          "INSERT INTO result_revisions (contest_id, revision, kind, published_at, published_by, reason, versions_json, engine_version, rules_hash) VALUES ('c1', ?1, 'final', 0, 'o', 'r', '{}', 'e', 'h')",
        )
        .bind(n)
        .run();
    await rev(1);
    await expect(rev(0)).rejects.toThrow(/CHECK/);
    await expect(rev(11)).rejects.toThrow(/CHECK/);
    const cert = (ref: string, kind = 'award') =>
      db()
        .prepare("INSERT INTO certificates (ref, contest_id, revision, player_id, callsign, kind) VALUES (?1, 'c1', 1, 1, 'G4AAA', ?2)")
        .bind(ref, kind)
        .run();
    await cert('ABCDEFGHJKMN');
    await expect(cert('SHORT')).rejects.toThrow(/CHECK/);
    await expect(cert('ABCDEFGHJKMP', 'medal')).rejects.toThrow(/CHECK/);
  });

  it('keeps contact exclusions written before 0005', async () => {
    const [m1, m2, m3, m4, m5, ...later] = env.TEST_MIGRATIONS;
    const all = await db()
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'")
      .all<{ name: string }>();
    await db().batch([db().prepare('PRAGMA foreign_keys = OFF'), ...all.results.reverse().map((t) => db().prepare(`DROP TABLE IF EXISTS "${t.name}"`))]);
    for (const q of [...m1!.queries, ...m2!.queries, ...m3!.queries, ...m4!.queries]) await db().prepare(q).run();
    await seed();
    await db().prepare("INSERT INTO contact_exclusions (player_id, contest_id, fingerprint, created_at, import_id) VALUES (1, 'c1', 'f1', 5, 'imp')").run();
    for (const q of m5!.queries) await db().prepare(q).run();
    expect(await db().prepare('SELECT fingerprint, import_id, adjustment_id FROM contact_exclusions').first()).toEqual({
      fingerprint: 'f1',
      import_id: 'imp',
      adjustment_id: null,
    });
    for (const m of later) for (const q of m.queries) await db().prepare(q).run();
  });
});
