/** 026 T002: migration 0013 adds the fun award tables and lets certificates be 'fun' (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;

const cols = async (t: string) => (await db().prepare(`PRAGMA table_info(${t})`).all<{ name: string }>()).results.map((c) => c.name);

const cert = (ref: string, kind: string) =>
  db()
    .prepare(
      "INSERT INTO certificates (ref, contest_id, revision, player_id, callsign, kind, award_id, place) VALUES (?1, 'c1', 1, 1, 'G0TST', ?2, 'grinder', 1)",
    )
    .bind(ref, kind);

describe('migration 0013_fun_awards', () => {
  beforeEach(async () => {
    await resetDb();
    await db()
      .prepare(
        "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('c1', 'C', 'judging', '{}', 'h', 0, 1, 2, 0, 0)",
      )
      .run();
  });

  it('creates both tables', async () => {
    expect(await cols('fun_award_settings')).toEqual(['contest_id', 'enabled', 'left_out_json', 'set_by', 'set_at', 'reason']);
    expect(await cols('fun_award_results')).toEqual(['contest_id', 'revision', 'kind', 'seq', 'player_id', 'callsign', 'measure', 'figure', 'joint']);
  });

  it('checks the settings flag and reason', async () => {
    const row = (enabled: number, reason: string) =>
      db()
        .prepare("INSERT OR REPLACE INTO fun_award_settings (contest_id, enabled, set_by, set_at, reason) VALUES ('c1', ?1, 'organiser:x', 0, ?2)")
        .bind(enabled, reason);
    await expect(row(2, 'r').run()).rejects.toThrow(/CHECK/);
    await expect(row(1, '').run()).rejects.toThrow(/CHECK/);
    await expect(row(1, 'x'.repeat(501)).run()).rejects.toThrow(/CHECK/);
    await row(1, 'x'.repeat(500)).run();
    expect((await db().prepare('SELECT left_out_json AS l FROM fun_award_settings').first<{ l: string }>())?.l).toBe('[]');
  });

  it('checks the results revision, figure and joint flag, one row per kind and seq', async () => {
    const row = (revision: number, figure: string, joint: number, seq = 0) =>
      db()
        .prepare(
          "INSERT INTO fun_award_results (contest_id, revision, kind, seq, player_id, callsign, measure, figure, joint) VALUES ('c1', ?1, 'grinder', ?4, 1, 'G0TST', 5, ?2, ?3)",
        )
        .bind(revision, figure, joint, seq);
    await expect(row(0, '5 QSOs', 0).run()).rejects.toThrow(/CHECK/);
    await expect(row(11, '5 QSOs', 0).run()).rejects.toThrow(/CHECK/);
    await expect(row(1, '', 0).run()).rejects.toThrow(/CHECK/);
    await expect(row(1, 'x'.repeat(121), 0).run()).rejects.toThrow(/CHECK/);
    await expect(row(1, '5 QSOs', 2).run()).rejects.toThrow(/CHECK/);
    await row(1, '5 QSOs', 1).run();
    await row(1, '5 QSOs', 1, 1).run();
    await expect(row(1, '5 QSOs', 1).run()).rejects.toThrow(/UNIQUE|PRIMARY KEY/);
  });

  it("accepts 'fun' certificates and still refuses other kinds", async () => {
    await cert('AAAAAAAAAAAA', 'fun').run();
    await cert('BBBBBBBBBBBB', 'award').run();
    await cert('CCCCCCCCCCCC', 'participation').run();
    await expect(cert('DDDDDDDDDDDD', 'prize').run()).rejects.toThrow(/CHECK/);
    await expect(cert('SHORT', 'fun').run()).rejects.toThrow(/CHECK/);
    const idx = (await db().prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'certificates'").all<{ name: string }>()).results;
    expect(idx.map((i) => i.name)).toContain('certificates_entrant');
    expect(await cols('certificates')).toEqual(['ref', 'contest_id', 'revision', 'player_id', 'callsign', 'kind', 'award_id', 'place', 'superseded_in']);
  });
});
