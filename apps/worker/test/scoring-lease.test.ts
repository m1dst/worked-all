/** 039 T011: one stepper per job at a time (FR-008; research R3, contracts/runner.md "Job lease"). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, type Client } from './client.js';
import { resetDb } from './helpers.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload } from './scoring-helpers.js';
import { createD1RefStore, type RefStore } from '../src/refdata/d1-store.js';
import { claimJob, createJob, createJobsStmts, getJob, nextActiveJob, stepJob, type JobRow } from '../src/scoring/jobs.js';
import { JOB_LEASE_SECONDS } from '../src/scoring/limits.js';

const store = () => createD1RefStore(env.DB);
let c: Client;
let pid: number;

const lease = (id: number) =>
  env.DB.prepare('SELECT leased_by, leased_until FROM scoring_jobs WHERE id = ?1').bind(id).first<{ leased_by: string | null; leased_until: number | null }>();
const hold = (id: number, by: string, until: number) =>
  env.DB.prepare('UPDATE scoring_jobs SET leased_by = ?2, leased_until = ?3 WHERE id = ?1').bind(id, by, until).run();

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M0TST']);
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
  const { importId } = await upload(c, recordsOf(g4oed1200));
  await finishAll(c, importId);
});

describe('the job lease (039)', () => {
  it('claims a free job, refuses one another holds, takes an expired one and renews its own', async () => {
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    const mine = await claimJob(env.DB, job, 'runner', NOW);
    expect(mine).toMatchObject({ id: job.id });
    expect(await lease(job.id)).toEqual({ leased_by: 'runner', leased_until: NOW + JOB_LEASE_SECONDS });

    expect(await claimJob(env.DB, job, 'page', NOW + 10)).toBeNull();
    expect(await claimJob(env.DB, job, 'runner', NOW + 10)).not.toBeNull();
    expect(await lease(job.id)).toEqual({ leased_by: 'runner', leased_until: NOW + 10 + JOB_LEASE_SECONDS });

    // Expired: anyone may take it.
    expect(await claimJob(env.DB, job, 'page', NOW + 10 + JOB_LEASE_SECONDS)).not.toBeNull();
    expect((await lease(job.id))!.leased_by).toBe('page');
  });

  it('a refused claim skips the step and changes nothing', async () => {
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    await hold(job.id, 'page', NOW + 30);
    const before = await getJob(env.DB, job.id);
    const r = await stepJob(env.DB, store(), job, NOW, { by: 'runner', maxContacts: 100 });
    expect(r).toMatchObject({ skipped: true, status: 'pending', contactsMapped: 0, rowsWritten: 0 });
    expect(await getJob(env.DB, job.id)).toEqual(before);
    expect(await lease(job.id)).toEqual({ leased_by: 'page', leased_until: NOW + 30 });
  });

  it('runner and cron steps clear their lease; a page step keeps it for 60 s', async () => {
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    const r1 = await stepJob(env.DB, store(), job, NOW, { by: 'runner', maxContacts: 100 });
    expect(r1.status).toBe('running');
    expect(await lease(job.id)).toEqual({ leased_by: null, leased_until: null });

    await stepJob(env.DB, store(), (await getJob(env.DB, job.id))!, NOW, { by: 'cron', maxContacts: 100 });
    expect(await lease(job.id)).toEqual({ leased_by: null, leased_until: null });

    await stepJob(env.DB, store(), (await getJob(env.DB, job.id))!, NOW + 5, { by: 'page', maxContacts: 100 });
    expect(await lease(job.id)).toEqual({ leased_by: 'page', leased_until: NOW + 5 + JOB_LEASE_SECONDS });

    // Finishing clears it, whoever finishes.
    let j = (await getJob(env.DB, job.id))!;
    for (let i = 0; i < 50 && j.status !== 'done'; i++) {
      await stepJob(env.DB, store(), j, NOW + 5, { by: 'page', maxContacts: 5000 });
      j = (await getJob(env.DB, job.id))!;
    }
    expect(j.status).toBe('done');
    expect(await lease(job.id)).toEqual({ leased_by: null, leased_until: null });
  });

  it('a step that throws clears its lease and still counts the attempt; the third fails the job', async () => {
    const broken = new Proxy({} as RefStore, {
      get: () => () => {
        throw new Error('store down');
      },
    });
    let job: JobRow = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    for (let i = 0; i < 2; i++) {
      await expect(stepJob(env.DB, broken, job, NOW, { by: 'page' })).rejects.toThrow();
      expect(await lease(job.id)).toEqual({ leased_by: null, leased_until: null });
      job = (await getJob(env.DB, job.id))!;
    }
    expect(job.attempts).toBe(2);
    expect((await stepJob(env.DB, broken, job, NOW, { by: 'runner' })).status).toBe('failed');
    expect(await lease(job.id)).toEqual({ leased_by: null, leased_until: null });
  });

  it('nextActiveJob skips a job with a live lease', async () => {
    await registerAs('M0TST', { now: NOW });
    const m0 = await playerId('M0TST');
    const a = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    const b = await createJob(env.DB, { contestId: 'wae-2027', playerId: m0, cause: 'organiser', now: NOW });
    expect((await nextActiveJob(env.DB, NOW))!.id).toBe(a.id);
    await hold(a.id, 'page', NOW + 30);
    expect((await nextActiveJob(env.DB, NOW))!.id).toBe(b.id);
    await hold(b.id, 'runner', NOW + 30);
    expect(await nextActiveJob(env.DB, NOW)).toBeNull();
    expect((await nextActiveJob(env.DB, NOW + 30))!.id).toBe(a.id);
  });

  it('restarting an active job clears its lease', async () => {
    const job = await createJob(env.DB, { contestId: 'wae-2027', playerId: pid, cause: 'organiser', now: NOW });
    await hold(job.id, 'page', NOW + 30);
    await env.DB.batch(createJobsStmts(env.DB, { contestId: 'wae-2027', playerIds: [pid], cause: 'alias', requestId: null, now: NOW + 1 }));
    expect(await lease(job.id)).toEqual({ leased_by: null, leased_until: null });
  });
});
