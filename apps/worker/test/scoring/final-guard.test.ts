/** 007 T011 (FR-016; research R8): a scoring job for a final contest closes without writing. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../helpers.js';
import { seasonInJudging, setStatus, JUDGING_NOW } from '../results-helpers.js';
import { playerId } from '../scoring-helpers.js';
import { createJob, stepJob } from '../../src/scoring/jobs.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';

const snapshot = async () =>
  JSON.stringify([
    (await env.DB.prepare('SELECT * FROM scores ORDER BY contest_id, board, player_id').all()).results,
    (await env.DB.prepare('SELECT contest_id, board, player_id, key, fingerprint FROM credits ORDER BY 1, 2, 3, 4').all()).results,
  ]);

describe('scoring jobs and final contests', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
  });

  it('closes the job as done and leaves scores and credits untouched', async () => {
    const pid = await playerId('G4OED');
    await setStatus('wae-2027', 'final');
    const before = await snapshot();
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: JUDGING_NOW });
    const r = await stepJob(env.DB, createD1RefStore(env.DB), job, JUDGING_NOW);
    expect(r.status).toBe('done');
    expect(await snapshot()).toBe(before);
    expect(await env.DB.prepare('SELECT status FROM scoring_jobs WHERE id = ?1').bind(job.id).first()).toEqual({ status: 'done' });
  });

  it('still re-scores a contest in judging', async () => {
    const pid = await playerId('G4OED');
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: JUDGING_NOW });
    let r = await stepJob(env.DB, createD1RefStore(env.DB), job, JUDGING_NOW);
    for (let i = 0; i < 20 && r.status !== 'done'; i++)
      r = await stepJob(
        env.DB,
        createD1RefStore(env.DB),
        (await env.DB.prepare('SELECT * FROM scoring_jobs WHERE id = ?1').bind(job.id).first())!,
        JUDGING_NOW,
      );
    expect(r.status).toBe('done');
    expect(r.contactsMapped).toBeGreaterThan(0);
  });
});
