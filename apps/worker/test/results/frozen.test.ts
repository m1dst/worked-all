/**
 * 007 T028 (US3; FR-016, FR-018, FR-020, SC-004; research R8): after finalising, nothing changes
 * the published results by itself: a new country file, a list revision, a rebuild by a newer
 * engine, scoring jobs, or an entrant deleting their account. A final contest never goes back.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, registerContest } from '../client.js';
import { resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging } from '../results-helpers.js';
import { playerId, wae2027 } from '../scoring-helpers.js';
import { applyCountry, ctyGermanyInAsia, runScoringUntilIdle } from '../season-005.js';
import { finalise } from '../../src/results/finalise.js';
import { makeAdjustment } from '../../src/results/adjust.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { addOverride } from '../../src/refdata/lists.js';
import { createJob, stepJob } from '../../src/scoring/jobs.js';
import { deleteAccount } from '../../src/entrants/deletion.js';
import { runCommand as scoring } from '../../../../scripts/scoring/commands.js';
import { runCommand as results } from '../../../../scripts/results/commands.js';

const LATER = JUDGING_NOW + 86_400;

async function published() {
  const c = client({ now: LATER });
  const api = await Promise.all(
    ['/contests/wae-2027/boards/overall', '/contests/wae-2027/boards/swindon', '/hall-of-fame'].map(async (p) => JSON.stringify((await c.get(p)).json)),
  );
  const tables = await Promise.all(
    ['result_revisions', 'result_rows', 'award_results', 'certificates'].map(async (t) =>
      JSON.stringify((await env.DB.prepare(`SELECT * FROM ${t} ORDER BY 1, 2, 3`).all()).results),
    ),
  );
  return [...api, ...tables].join('\n');
}

describe('final results are frozen', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
    await finalise(env.DB, { contestId: 'wae-2027', actor: 'judge', reason: 'results night', now: JUDGING_NOW });
  });

  it('a new country file, a list revision, scoring jobs and a newer engine’s rebuild change nothing', async () => {
    const before = await published();
    await applyCountry(ctyGermanyInAsia, LATER);
    await addOverride(createD1RefStore(env.DB), { list: 'members', call: 'DL1NEW', from: 0, reason: 'late join', author: 'o', now: LATER });
    await runScoringUntilIdle(LATER);
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: await playerId('G4OED'), cause: 'country', now: LATER });
    await stepJob(env.DB, createD1RefStore(env.DB), job, LATER);
    // A newer engine: scores look stale, and a rebuild is requested and applied.
    await env.DB.prepare("UPDATE scores SET engine_version = '0.0.1' WHERE contest_id = 'wae-2027'").run();
    const r = await scoring({ db: env.DB, now: LATER, actor: 'o' } as never, ['rebuild', 'wae-2027', '--apply', '--reason', 'new engine']);
    expect(r.text).toMatch(/final, so nothing was written|identical/);
    expect(await published()).toBe(before);
  });

  it('an entrant deleting their account leaves the published results unchanged (FR-020)', async () => {
    const before = await published();
    await deleteAccount(env.DB, { playerId: await playerId('M1DST'), callsign: 'M1DST', actor: 'entrant', reason: 'asked', now: LATER });
    await runScoringUntilIdle(LATER);
    expect(await published()).toBe(before);
  });

  it('never goes back: advance, register and a second finalise all leave it final; adjustments become pending corrections', async () => {
    expect((await results({ db: env.DB, now: LATER, actor: 'o' }, ['advance', 'wae-2027', '--reason', 'x'])).code).toBe(1);
    await expect(registerContest(wae2027, 'open')).rejects.toThrow(/final/);
    await expect(finalise(env.DB, { contestId: 'wae-2027', actor: 'o', reason: 'again', now: LATER })).rejects.toMatchObject({ code: 'CANNOT_FINALISE' });
    expect(await env.DB.prepare("SELECT status FROM contests WHERE id = 'wae-2027'").first()).toEqual({ status: 'final' });
    const before = await published();
    const a = await makeAdjustment(env.DB, {
      contestId: 'wae-2027',
      callsign: 'G4OED',
      kind: 'points',
      board: 'overall',
      amount: 5,
      publicReason: 'Appeal',
      actor: 'o',
      reason: 'r',
      now: LATER,
    });
    expect(a.phase).toBe('correction');
    expect(await published()).toBe(before);
  });
});
