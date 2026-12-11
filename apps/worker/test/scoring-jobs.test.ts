/** 005 T027: scoring jobs rebuild one entrant's contest in bounded steps (research R6). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, type Client } from './client.js';
import { resetDb } from './helpers.js';
import { expectRebuildEqual, finishAll, NOW, playerId, recordsOf, setupWae, upload } from './scoring-helpers.js';
import { createD1RefStore, type RefStore } from '../src/refdata/d1-store.js';
import { activeJob, createJob, getJob, stepJob, type JobRow } from '../src/scoring/jobs.js';

const records = recordsOf(g4oed1200);
const store = () => createD1RefStore(env.DB);
let c: Client;
let pid: number;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
});

async function runToEnd(id: number, max: number, now = NOW) {
  const steps = [];
  for (let i = 0; i < 100; i++) {
    const job = (await getJob(env.DB, id))!;
    if (job.status === 'done' || job.status === 'failed') break;
    steps.push(await stepJob(env.DB, store(), job, now, { maxContacts: max }));
  }
  return steps;
}

describe('scoring jobs', () => {
  it('steps through contacts with winners in state_json, then applies the differences and scores', async () => {
    const { importId } = await upload(c, records);
    await finishAll(c, importId);
    const before = (await env.DB.prepare("SELECT total FROM scores WHERE board = 'overall'").first<{ total: number }>())!.total;
    // Tamper: drop one credit and add a bogus one; the job must restore the truth.
    await env.DB.prepare(
      "DELETE FROM credits WHERE (contest_id, player_id, board, key) = (SELECT contest_id, player_id, board, key FROM credits WHERE board = 'overall' ORDER BY contest_id, player_id, board, key LIMIT 1)",
    ).run();
    await env.DB.prepare(
      "INSERT INTO credits (contest_id, board, player_id, key, fingerprint, qso_at, call, points, dims_json) VALUES ('wae-2027', 'overall', ?1, 'BOGUS', 'x', 0, 'X', 1, '{}')",
    )
      .bind(pid)
      .run();
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    const first = await stepJob(env.DB, store(), job, NOW, { maxContacts: 300 });
    // At most 300; the CPU guard may stop the step sooner under load (STEP_CPU_MS).
    expect(first).toMatchObject({ status: 'running', rowsWritten: 1 });
    expect(first.contactsMapped).toBeGreaterThan(0);
    expect(first.contactsMapped).toBeLessThanOrEqual(300);
    const mid = (await getJob(env.DB, job.id))!;
    expect(mid.state_json!.length).toBeGreaterThan(100);
    expect(mid.cursor).toBeTruthy();
    const rest = await runToEnd(job.id, 300);
    const last = rest.at(-1)!;
    expect(last).toMatchObject({ status: 'done', oldTotal: before, newTotal: before });
    expect((await getJob(env.DB, job.id))!).toMatchObject({ status: 'done', state_json: null, old_total: before, new_total: before });
    await expectRebuildEqual('wae-2027', pid);
  });

  it('applies only the differences: a job with nothing to change writes little', async () => {
    const { importId } = await upload(c, records);
    await finishAll(c, importId);
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    const steps = await runToEnd(job.id, 2000);
    // The CPU guard may split the work under load (one row per intermediate step); the final
    // step changes no credits, so it writes only the score rows and the job.
    expect(steps.at(-1)!.status).toBe('done');
    expect(steps.at(-1)!.rowsWritten).toBeLessThan(12);
    expect(steps.slice(0, -1).every((s) => s.rowsWritten === 1)).toBe(true);
  });

  it('an upload during a job is reflected; finish skips the contest while the job is active', async () => {
    const first = await upload(c, records.slice(0, 600));
    await finishAll(c, first.importId);
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    await stepJob(env.DB, store(), job, NOW, { maxContacts: 200 });
    c.now = NOW + 60;
    const second = await upload(c, records.slice(600));
    const fin = await finishAll(c, second.importId);
    expect(fin[0].contest.job).toEqual({ id: job.id });
    await runToEnd(job.id, 200, NOW + 120);
    await expectRebuildEqual('wae-2027', pid, NOW + 120);
  });

  it('keeps one active job per contest and entrant', async () => {
    const a = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'alias', now: NOW });
    const b = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'country', now: NOW + 1 });
    expect(b.id).toBe(a.id);
    expect(b.cause).toBe('country');
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM scoring_jobs WHERE status IN ('pending', 'running')").first<{ n: number }>())!.n).toBe(1);
  });

  it('three failures mark a job failed', async () => {
    const broken = new Proxy({} as RefStore, {
      get: () => () => {
        throw new Error('store down for G4OED');
      },
    });
    let job: JobRow = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    for (let i = 0; i < 2; i++) {
      await expect(stepJob(env.DB, broken, job, NOW)).rejects.toThrow();
      job = (await getJob(env.DB, job.id))!;
    }
    const r = await stepJob(env.DB, broken, job, NOW);
    expect(r.status).toBe('failed');
    const row = (await env.DB.prepare('SELECT status, attempts, error FROM scoring_jobs WHERE id = ?1').bind(job.id).first<Record<string, unknown>>())!;
    expect(row).toMatchObject({ status: 'failed', attempts: 3 });
    expect(row.error).not.toContain('G4OED');
    expect(await activeJob(env.DB, 'wae-2027', pid)).toBeNull();
  });
});
