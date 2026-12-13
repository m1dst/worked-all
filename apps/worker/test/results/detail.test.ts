/**
 * 034 T013 (US1; FR-009, SC-004; research R9): the detail-only backfill for contests scored before
 * 034. It fills `scores` detail that is missing or different and the current revision's missing
 * `result_rows` detail, from the stored credits; it never changes a total, rank, award,
 * certificate or revision; a second run does nothing; it refuses while scoring is in progress.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Contest } from '@worked-all/rules-engine';
import { applyDetailStmts, planDetail } from '../../src/results/detail.js';
import { finalise } from '../../src/results/finalise.js';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { recount } from '../period-detail-helpers.js';
import { CONTEST, RERUN_NOW, refStore, scrabble2026, scrabbleIn, sourceFiles } from '../rerun/helpers.js';

const NOW = RERUN_NOW + 3600;
const db = () => env.DB;

/** Everything results-related except the detail columns. */
async function untouched(): Promise<string> {
  const q = async (sql: string) => JSON.stringify((await db().prepare(sql).bind(CONTEST).all()).results);
  return [
    await q(
      'SELECT board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, computed_at FROM scores WHERE contest_id = ?1 ORDER BY 1, 2',
    ),
    await q(
      'SELECT revision, board, player_id, rank, callsign, total, adjustment, breakdown_json, bonuses_json FROM result_rows WHERE contest_id = ?1 ORDER BY 1, 2, 3',
    ),
    await q('SELECT * FROM award_results WHERE contest_id = ?1 ORDER BY revision, award_id, place, seq'),
    await q('SELECT * FROM certificates WHERE contest_id = ?1 ORDER BY 1, 2, 3'),
    await q('SELECT * FROM result_revisions WHERE contest_id = ?1 ORDER BY revision'),
    await q('SELECT * FROM fun_award_results WHERE contest_id = ?1 ORDER BY revision, kind, seq'),
  ].join('\n');
}

const version = async () =>
  (await db().prepare('SELECT scores_version AS v FROM contest_versions WHERE contest_id = ?1').bind(CONTEST).first<{ v: number }>())?.v ?? 0;

describe('results detail (the backfill)', () => {
  beforeEach(async () => {
    await scrabbleIn('judging');
    await runImport(db(), refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
    await finalise(db(), { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    // As a contest finalised before 034: no detail anywhere.
    await db().batch([
      db().prepare('UPDATE scores SET detail_json = NULL WHERE contest_id = ?1').bind(CONTEST),
      db().prepare('UPDATE result_rows SET detail_json = NULL WHERE contest_id = ?1').bind(CONTEST),
    ]);
  });

  it('plans the rows to fill, and the dry run writes nothing', async () => {
    const before = await untouched();
    const plan = (await planDetail(db(), CONTEST))!;
    const periodRows = (await db().prepare("SELECT COUNT(*) AS n FROM scores WHERE contest_id = ?1 AND board <> 'year'").bind(CONTEST).first<{ n: number }>())!
      .n;
    expect(plan.scores.length).toBe(periodRows);
    expect(plan.resultRows.length).toBe(
      (await db().prepare("SELECT COUNT(*) AS n FROM result_rows WHERE contest_id = ?1 AND board <> 'year'").bind(CONTEST).first<{ n: number }>())!.n,
    );
    expect(plan.revision).toBe(1);
    expect(await untouched()).toBe(before);
    expect((await db().prepare('SELECT COUNT(*) AS n FROM scores WHERE detail_json IS NOT NULL').first<{ n: number }>())!.n).toBe(0);
  });

  it('applies detail equal to a recount, changing nothing else, and bumps the contest’s version', async () => {
    const before = await untouched();
    const v0 = await version();
    await db().batch(applyDetailStmts(db(), (await planDetail(db(), CONTEST))!, NOW));
    expect(await untouched()).toBe(before);
    expect(await version()).toBe(v0 + 1);
    const want = await recount(CONTEST, scrabble2026 as unknown as Contest);
    for (const table of ['scores', 'result_rows'])
      for (const r of (
        await db().prepare(`SELECT player_id, board, detail_json FROM ${table} WHERE contest_id = ?1 AND board <> 'year'`).bind(CONTEST).all<{
          player_id: number;
          board: string;
          detail_json: string | null;
        }>()
      ).results)
        expect(JSON.parse(r.detail_json!), `${table} ${r.player_id} ${r.board}`).toEqual(want.get(`${r.player_id}|${r.board}`));
  });

  it('a second run has nothing to do', async () => {
    await db().batch(applyDetailStmts(db(), (await planDetail(db(), CONTEST))!, NOW));
    const again = (await planDetail(db(), CONTEST))!;
    expect([again.scores.length, again.resultRows.length]).toEqual([0, 0]);
    expect(applyDetailStmts(db(), again, NOW)).toEqual([]);
  });

  it('never replaces a revision’s stored detail', async () => {
    await db().prepare('UPDATE result_rows SET detail_json = \'{"contacts":0,"bonuses":{}}\' WHERE contest_id = ?1').bind(CONTEST).run();
    expect((await planDetail(db(), CONTEST))!.resultRows).toEqual([]);
  });

  it('refuses while scoring is in progress, and knows no unknown contest', async () => {
    const pid = (await db().prepare('SELECT player_id FROM entries WHERE contest_id = ?1 LIMIT 1').bind(CONTEST).first<{ player_id: number }>())!.player_id;
    await db()
      .prepare("INSERT INTO scoring_jobs (contest_id, player_id, cause, status, created_at, updated_at) VALUES (?1, ?2, 'organiser', 'pending', 0, 0)")
      .bind(CONTEST, pid)
      .run();
    await expect(planDetail(db(), CONTEST)).rejects.toThrow(/Scoring is in progress/);
    expect(await planDetail(db(), 'nope-2026')).toBeNull();
  });
});
