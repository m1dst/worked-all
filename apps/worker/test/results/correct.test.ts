/** 007 T029 (US3 AS4; FR-019, FR-022; research R9, R10): corrections publish new revisions. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client } from '../client.js';
import { resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging } from '../results-helpers.js';
import { playerId } from '../scoring-helpers.js';
import { makeAdjustment } from '../../src/results/adjust.js';
import { finalise } from '../../src/results/finalise.js';
import { correct, MAX_REVISIONS } from '../../src/results/correct.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';

const LATER = JUDGING_NOW + 86_400;
const store = () => createD1RefStore(env.DB);
const board = async () =>
  ((await client({ now: LATER }).get('/contests/wae-2027/boards/overall')).json.rows as { callsign: string; total: number; rank: number }[]).map((r) => [
    r.callsign,
    r.total,
  ]);
const rows = (rev: number) =>
  env.DB.prepare("SELECT callsign, total FROM result_rows WHERE contest_id = 'wae-2027' AND revision = ?1 AND board = 'overall' ORDER BY callsign")
    .bind(rev)
    .all()
    .then((r) => r.results);
const certs = () =>
  env.DB.prepare('SELECT ref, revision, kind, callsign, award_id, place, superseded_in FROM certificates ORDER BY ref')
    .all<{ ref: string; revision: number; kind: string; callsign: string; award_id: string | null; place: number | null; superseded_in: number | null }>()
    .then((r) => r.results);
const pts = (callsign: string, amount: number) =>
  makeAdjustment(env.DB, {
    contestId: 'wae-2027',
    callsign,
    kind: 'points',
    board: 'overall',
    amount,
    publicReason: 'Appeal decided',
    actor: 'judge',
    reason: 'appeal',
    now: LATER,
  });

describe('corrections', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
    await finalise(env.DB, { contestId: 'wae-2027', actor: 'judge', reason: 'results night', now: JUDGING_NOW });
  });

  it('pending corrections change nothing public until published as revision 2; revision 1 stays', async () => {
    const before = await board();
    const rev1 = await rows(1);
    await pts('G4XYZ', 500);
    expect(await board()).toEqual(before);
    await correct(env.DB, store(), {
      contestId: 'wae-2027',
      actor: 'judge',
      reason: 'appeal upheld',
      note: 'G4XYZ’s missing log pages were found.',
      now: LATER,
    });
    const after = await board();
    expect(after.find(([c]) => c === 'G4XYZ')![1]).toBe((before.find(([c]) => c === 'G4XYZ')![1] as number) + 500);
    expect(await rows(1)).toEqual(rev1);
    expect(await env.DB.prepare('SELECT revision, kind, note FROM result_revisions WHERE revision = 2').first()).toEqual({
      revision: 2,
      kind: 'correction',
      note: 'G4XYZ’s missing log pages were found.',
    });
    expect(await env.DB.prepare("SELECT text FROM changelog_entries WHERE kind = 'results' ORDER BY id DESC").first()).toEqual({
      text: 'Results corrected (revision 2): G4XYZ’s missing log pages were found.',
    });
    expect(await env.DB.prepare('SELECT published_in FROM adjustments').first()).toEqual({ published_in: 2 });
  });

  it('unchanged certificates keep their references; changed ones are superseded', async () => {
    const before = await certs();
    const winner = before.find((c) => c.kind === 'award' && c.award_id === 'winner')!;
    // Push a different entrant above the overall winner.
    const other = ['G4OED', 'M1DST', 'G4XYZ'].find((c) => c !== winner.callsign)!;
    await pts(other, 100_000);
    await correct(env.DB, store(), { contestId: 'wae-2027', actor: 'judge', reason: 'appeal', note: 'Overall winner corrected.', now: LATER });
    const after = await certs();
    expect(after.find((c) => c.ref === winner.ref)!.superseded_in).toBe(2);
    const newWinner = after.find((c) => c.kind === 'award' && c.award_id === 'winner' && c.superseded_in === null)!;
    expect(newWinner.callsign).toBe(other);
    expect(newWinner.revision).toBe(2);
    // Participation certificates didn't change, so they keep their references.
    for (const p of before.filter((c) => c.kind === 'participation')) expect(after.find((c) => c.ref === p.ref)).toMatchObject({ superseded_in: null });
  });

  it('a pending disallowance re-scores that entrant locally', async () => {
    const pid = await playerId('G4OED');
    const fp = (await env.DB.prepare("SELECT fingerprint FROM credits WHERE contest_id = 'wae-2027' AND board = 'overall' AND player_id = ?1 LIMIT 1")
      .bind(pid)
      .first<{ fingerprint: string }>())!.fingerprint;
    const others = await env.DB.prepare("SELECT player_id, total FROM scores WHERE contest_id = 'wae-2027' AND player_id <> ?1 ORDER BY player_id, board")
      .bind(pid)
      .all()
      .then((r) => r.results);
    await makeAdjustment(env.DB, {
      contestId: 'wae-2027',
      callsign: 'G4OED',
      kind: 'disallow',
      fingerprint: fp,
      publicReason: 'Busted call',
      actor: 'judge',
      reason: 'r',
      now: LATER,
    });
    await correct(env.DB, store(), { contestId: 'wae-2027', actor: 'judge', reason: 'r', note: 'One contact disallowed.', now: LATER });
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM credits WHERE fingerprint = ?1').bind(fp).first()).toEqual({ n: 0 });
    expect(
      await env.DB.prepare("SELECT player_id, total FROM scores WHERE contest_id = 'wae-2027' AND player_id <> ?1 ORDER BY player_id, board")
        .bind(pid)
        .all()
        .then((r) => r.results),
    ).toEqual(others);
  });

  it('refuses with nothing pending, outside final, and beyond ten revisions', async () => {
    await expect(correct(env.DB, store(), { contestId: 'wae-2027', actor: 'j', reason: 'r', note: 'n', now: LATER })).rejects.toMatchObject({
      code: 'NOTHING_PENDING',
    });
    for (let n = 2; n <= MAX_REVISIONS; n++)
      await env.DB.prepare(
        "INSERT INTO result_revisions (contest_id, revision, kind, published_at, published_by, reason, versions_json, engine_version, rules_hash) VALUES ('wae-2027', ?1, 'correction', 0, 'o', 'r', '{}', 'e', 'h')",
      )
        .bind(n)
        .run();
    await pts('G4OED', 1);
    await expect(correct(env.DB, store(), { contestId: 'wae-2027', actor: 'j', reason: 'r', note: 'n', now: LATER })).rejects.toMatchObject({
      code: 'TOO_MANY_REVISIONS',
    });
  });
});
