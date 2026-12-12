/**
 * 027 T026 (US5; FR-001, SC-006): the approved photo's version in the leaderboard, entrant and
 * results views, null for the badge (no photo, or a suspended entrant), with no extra queries.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { AVATAR_FIXTURES } from '../../../../tests/fixtures/avatars/fixtures.js';
import { boardView, finalRecord } from '../../src/public/boards.js';
import { clearPublicMemo } from '../../src/public/cache.js';
import { resultsBoardView } from '../../src/public/results.js';
import { bumpScoresStmt } from '../../src/public/versions.js';
import { getContest } from '../../src/contests/store.js';
import { addOrganiser } from '../../src/organisers/role.js';
import { client, registerAs } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { NOW, playerId, setupWae } from '../scoring-helpers.js';

const uri = (name: string, type: string) => `data:${type};base64,${AVATAR_FIXTURES[name]!}`;
const webp = { large: uri('large.webp', 'image/webp'), small: uri('small.webp', 'image/webp') };
const db = () => env.DB;

async function score(pid: number, total: number) {
  await db().batch([
    db()
      .prepare(
        "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at, grp) VALUES ('wae-2027', ?1, 'active', 0, 'entrant', 0, NULL)",
      )
      .bind(pid),
    db()
      .prepare(
        `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
         VALUES ('wae-2027', 'overall', ?1, ?2, ?2, ?2, ?3, NULL, '{}', '[]', '{}', 'x', 'h', 0)`,
      )
      .bind(pid, total, 1000 + total),
  ]);
}
/** An approved photo straight into the table (the views read only its id). */
const approveDirect = (pid: number) =>
  db()
    .prepare(
      "INSERT INTO avatars (player_id, state, type, large, small, sha256, submitted_at, approved_at, approved_by) VALUES (?1, 'approved', 'image/webp', x'00', x'00', 'h', 0, 0, 'test')",
    )
    .bind(pid)
    .run();
const rowOf = <T extends { callsign: string }>(rows: T[], call: string) => rows.find((r) => r.callsign === call)!;

beforeEach(async () => {
  await resetDb();
  clearPublicMemo();
});

describe('the leaderboard and the entrant page', () => {
  it('carry the version once a photo is approved (the bump rebuilds the cached board), and null when suspended', async () => {
    await setupWae(['G4AAA', 'G4BBB', 'G0ORG']);
    const { c } = await registerAs('G4AAA', { now: NOW });
    await registerAs('G4BBB', { now: NOW });
    const { c: o } = await registerAs('G0ORG', { now: NOW });
    await addOrganiser(db(), { callsign: 'G0ORG', actor: 'organiser:cli', reason: 'test', now: NOW });
    await score(await playerId('G4AAA'), 20);
    await score(await playerId('G4BBB'), 10);

    const board = async () => (await client({ now: NOW }).get('/contests/wae-2027/boards/overall')).json.rows as { callsign: string; avatar: number | null }[];
    expect((await board()).map((r) => r.avatar)).toEqual([null, null]);

    const id = (await c.post('/me/avatar', webp)).json.waiting.id;
    expect(rowOf(await board(), 'G4AAA').avatar).toBeNull();
    const { version } = (await o.post(`/organiser/avatars/${id}/approve`, {})).json;
    clearPublicMemo();
    expect(rowOf(await board(), 'G4AAA').avatar).toBe(version);
    expect(rowOf(await board(), 'G4BBB').avatar).toBeNull();
    expect((await client({ now: NOW }).get('/contests/wae-2027/entrants/G4AAA')).json.avatar).toBe(version);
    expect((await client({ now: NOW }).get('/contests/wae-2027/entrants/G4BBB')).json.avatar).toBeNull();

    await db().batch([db().prepare("UPDATE players SET status = 'suspended' WHERE callsign = 'G4AAA'"), bumpScoresStmt(db(), 'wae-2027', NOW)]);
    clearPublicMemo();
    expect(rowOf(await board(), 'G4AAA').avatar).toBeNull();
  });

  it('a 200-row board takes the same number of queries with photos as without (SC-006)', async () => {
    await setupWae([]);
    await db()
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
         INSERT INTO players (callsign, status, created_at, updated_at) SELECT 'G' || i || 'AV', 'active', 0, 0 FROM n`,
      )
      .run();
    const ids = (await db().prepare("SELECT id FROM players WHERE callsign LIKE 'G%AV'").all<{ id: number }>()).results.map((r) => r.id);
    for (const [i, pid] of ids.entries()) await score(pid, i);

    const count = async () => {
      const counted = countingDb(db());
      const view = await boardView(counted.db, 'wae-2027', 'overall');
      return { queries: counted.queries(), view: view! };
    };
    const before = await count();
    expect(before.view.rows).toHaveLength(200);
    expect(before.view.rows.every((r) => r.avatar === null)).toBe(true);
    for (const pid of ids) await approveDirect(pid);
    const after = await count();
    expect(after.view.rows.every((r) => typeof r.avatar === 'number')).toBe(true);
    expect(after.queries).toBe(before.queries);
  });
});

describe('published results', () => {
  it("carry the version for an active entrant's approved photo, and null otherwise", async () => {
    await setupWae(['G4AAA', 'G4BBB', 'G4CCC']);
    for (const call of ['G4AAA', 'G4BBB', 'G4CCC']) await registerAs(call, { now: NOW });
    const [a, b, cc] = [await playerId('G4AAA'), await playerId('G4BBB'), await playerId('G4CCC')];
    await db()
      .prepare(
        "INSERT INTO result_revisions (contest_id, revision, kind, published_at, published_by, reason, versions_json, engine_version, rules_hash) VALUES ('wae-2027', 1, 'final', 0, 'test', 'test', '{}', 'x', 'h')",
      )
      .run();
    for (const [rank, pid, call] of [
      [1, a, 'G4AAA'],
      [2, b, 'G4BBB'],
      [3, cc, 'G4CCC'],
    ] as const)
      await db()
        .prepare(
          "INSERT INTO result_rows (contest_id, revision, board, player_id, rank, callsign, grp, total, breakdown_json, bonuses_json) VALUES ('wae-2027', 1, 'overall', ?1, ?2, ?3, NULL, ?4, '{}', '[]')",
        )
        .bind(pid, rank, call, 10 - rank)
        .run();
    await approveDirect(a);
    await approveDirect(cc);
    await db().prepare('UPDATE players SET status = ?1 WHERE id = ?2').bind('suspended', cc).run();
    const v = (await db().prepare('SELECT id FROM avatars WHERE player_id = ?1').bind(a).first<{ id: number }>())!.id;

    const { contest } = (await getContest(db(), 'wae-2027'))!;
    const rows = (await resultsBoardView(db(), 'wae-2027', contest, 'overall'))!.rows;
    expect(rows.map((r) => [r.callsign, r.avatar])).toEqual([
      ['G4AAA', v],
      ['G4BBB', null],
      ['G4CCC', null],
    ]);
    const rec = (await finalRecord(db(), 'wae-2027', 'overall'))!.get('overall')!;
    expect(rec.map((r) => [r.callsign, r.avatar])).toEqual([
      ['G4AAA', v],
      ['G4BBB', null],
      ['G4CCC', null],
    ]);
  });
});
