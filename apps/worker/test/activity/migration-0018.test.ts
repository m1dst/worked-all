/** 030 T002: migration 0018 adds the organiser activity summaries (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../helpers.js';

const db = () => env.DB;
const count = async (t: string) => (await db().prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n;
const columns = async (t: string) =>
  (await db().prepare(`SELECT name FROM pragma_table_info('${t}') ORDER BY cid`).all<{ name: string }>()).results.map((r) => r.name);
const week = (w: string, uploads = 0) => db().prepare("INSERT INTO activity_weeks (contest_id, week, uploads) VALUES ('wae', ?1, ?2)").bind(w, uploads).run();

describe('migration 0018_activity', () => {
  beforeEach(async () => {
    await resetDb();
    await db().prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'G4ACA', 0, 0)").run();
    await db()
      .prepare(
        "INSERT INTO imports (id, player_id, client_token, mode, status, batch_count, created_at, updated_at) VALUES ('imp1', 1, 't1', 'merge', 'receiving', 2, 0, 0)",
      )
      .run();
  });

  it('adds the three tables with the data model columns', async () => {
    expect(await columns('activity_weeks')).toEqual(['contest_id', 'week', 'uploads', 'uploaders', 'accepted', 'removed', 'hand', 'improved']);
    expect(await columns('member_activity')).toEqual(['player_id', 'last_upload_at', 'uploads', 'last_source', 'hand']);
    expect(await columns('import_scheme_counts')).toEqual(['import_id', 'contest_id', 'accepted']);
  });

  it('keeps weeks to 8 characters, one row per scheme and week, and every count at 0 or more', async () => {
    await week('2026-W50');
    await expect(week('2026-W5')).rejects.toThrow(/CHECK/);
    await expect(week('2026-W50')).rejects.toThrow(/UNIQUE|PRIMARY/);
    await expect(week('2026-W51', -1)).rejects.toThrow(/CHECK/);
    for (const col of ['uploaders', 'accepted', 'removed', 'hand', 'improved'])
      await expect(db().prepare(`UPDATE activity_weeks SET ${col} = -1`).run(), col).rejects.toThrow(/CHECK/);
    await expect(db().prepare('INSERT INTO member_activity (player_id, uploads) VALUES (1, -1)').run()).rejects.toThrow(/CHECK/);
    await expect(db().prepare("INSERT INTO import_scheme_counts (import_id, contest_id, accepted) VALUES ('imp1', 'wae', -1)").run()).rejects.toThrow(/CHECK/);
  });

  it('deleting a player removes their activity row; deleting an upload removes its staging rows', async () => {
    await db().prepare("INSERT INTO import_scheme_counts (import_id, contest_id, accepted) VALUES ('imp1', 'wae', 3)").run();
    await db().prepare('DELETE FROM imports WHERE id = ?1').bind('imp1').run();
    expect(await count('import_scheme_counts')).toBe(0);
    await db().prepare("INSERT INTO member_activity (player_id, last_upload_at, uploads, last_source) VALUES (1, 5, 1, 'adif')").run();
    await db().prepare('DELETE FROM players WHERE id = 1').run();
    expect(await count('member_activity')).toBe(0);
  });

  it('limits the last source to 60 characters', async () => {
    await expect(db().prepare('INSERT INTO member_activity (player_id, last_source) VALUES (1, ?1)').bind('x'.repeat(61)).run()).rejects.toThrow(/CHECK/);
  });
});

describe('account deletion (004) and the activity summary', () => {
  it("removes the member's activity row, since the players row is kept", async () => {
    await resetDb();
    await db().prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'G4ACA', 0, 0)").run();
    await db().prepare("INSERT INTO member_activity (player_id, last_upload_at, uploads, last_source) VALUES (1, 5, 1, 'adif')").run();
    const { deleteAccount } = await import('../../src/entrants/deletion.js');
    await deleteAccount(db(), { playerId: 1, callsign: 'G4ACA', actor: 'e2e', reason: 'test', now: 10 });
    expect(await count('member_activity')).toBe(0);
  });
});
