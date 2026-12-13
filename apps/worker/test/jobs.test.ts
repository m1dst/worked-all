/** 003 T020: the hourly dispatcher runs freeze, then at most one heavy job, in priority order. */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { nextDailyAt, runRefdataJobs, type JobHandlers } from '../src/refdata/jobs.js';
import { DAY, HOUR, JAN_15 } from './helpers.js';

const calls: string[] = [];
const stub =
  (name: string, result: { outcome?: string; cursor?: string | null; again?: boolean } = {}) =>
  async () => {
    calls.push(name);
    return {
      outcome: result.outcome ?? 'ok',
      counts: { n: 1 },
      ...(result.cursor !== undefined ? { cursor: result.cursor } : {}),
      ...(result.again ? { again: true } : {}),
    };
  };
const stubs = (over: Partial<JobHandlers> = {}): JobHandlers => ({
  'country-stage': stub('country-stage'),
  'country-check': stub('country-check'),
  'members-sync': stub('members-sync'),
  'invited-sync': stub('invited-sync'),
  'organiser-digest': stub('organiser-digest'),
  prune: stub('prune'),
  scoring: stub('scoring'),
  snapshot: stub('snapshot'),
  newsletter: stub('newsletter'),
  qrz: stub('qrz'),
  ...over,
});
const cfg = { ...env, MEMBERS_CSV_URL: 'https://sheet.test/members.csv', INVITED_CSV_URLS: '{"SWINDON":"https://sheet.test/swindon.csv"}' };
const store = () => createD1RefStore(env.DB);
const states = async () => store().jobStates();
let logs: string[] = [];

beforeEach(() => {
  calls.length = 0;
  logs = [];
  vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
    logs.push(String(line));
  });
});
afterEach(() => vi.restoreAllMocks());

describe('nextDailyAt', () => {
  it('is the next 03:00 UTC strictly after now', () => {
    expect(nextDailyAt(Date.UTC(2027, 0, 15, 2, 59) / 1000, 3)).toBe(Date.UTC(2027, 0, 15, 3) / 1000);
    expect(nextDailyAt(Date.UTC(2027, 0, 15, 3) / 1000, 3)).toBe(Date.UTC(2027, 0, 16, 3) / 1000);
    expect(nextDailyAt(Date.UTC(2027, 0, 15, 12) / 1000, 3)).toBe(Date.UTC(2027, 0, 16, 3) / 1000);
  });
});

describe('runRefdataJobs', () => {
  it('always freezes contests whose uploads have closed, before anything else', async () => {
    const s = store();
    await s.batch([
      s.upsertPolicyStmt({
        contestId: 'closed',
        countryPolicy: 'follow',
        pinnedVersion: null,
        membershipAt: 'qso',
        listPolicies: {},
        uploadsCloseAt: JAN_15 - 10,
        status: 'open',
      }),
    ]);
    const r = await runRefdataJobs(cfg, JAN_15, { jobs: stubs() });
    expect((await s.getPolicy('closed'))?.frozenAt).toBe(JAN_15 - 10);
    expect(r.counts.frozen).toBe(1);
  });

  it('runs one heavy job per invocation, in priority order, scheduling each next run', async () => {
    const s = store();
    await s.batch([
      s.putStagingStmt({
        marker: 'VER20270115',
        sourceUrl: 'u',
        retrievedAt: 1,
        etag: null,
        lastModified: null,
        rawText: 'x',
        sha256: null,
        stage: 'fetched',
        versionId: null,
        cursor: null,
      }),
    ]);
    await runRefdataJobs(cfg, JAN_15, { jobs: stubs() });
    expect(calls).toEqual(['country-stage']);
    await s.batch([s.deleteStagingStmt()]);
    for (let i = 0; i < 4; i++) await runRefdataJobs(cfg, JAN_15 + i * HOUR, { jobs: stubs() });
    expect(calls).toEqual(['country-stage', 'country-check', 'members-sync', 'invited-sync', 'prune']);
    const st = await states();
    expect(st.get('country-check')).toMatchObject({ lastStatus: 'ok', nextRunAt: JAN_15 + 6 * HOUR });
    expect(st.get('members-sync')?.nextRunAt).toBe(Date.UTC(2027, 0, 16, 3) / 1000);
    expect(st.get('prune')?.nextRunAt).toBe(JAN_15 + 3 * HOUR + 7 * DAY);
    // Nothing further is due an hour later.
    const r = await runRefdataJobs(cfg, JAN_15 + 4 * HOUR, { jobs: stubs() });
    expect(r.job).toBe('none');
    expect(calls).toHaveLength(5);
  });

  it('runs the country check every 6 hours', async () => {
    const only = stubs({ 'members-sync': stub('members-sync'), prune: stub('prune') });
    const noSheets = { ...env };
    const seen: number[] = [];
    for (let h = 0; h < 24; h++) {
      const before = calls.length;
      await runRefdataJobs(noSheets, JAN_15 + h * HOUR, { jobs: only });
      if (calls.slice(before).includes('country-check')) seen.push(h);
    }
    expect(seen).toEqual([0, 6, 12, 18]);
  });

  it('skips the sheet syncs when no sheet is configured', async () => {
    for (let h = 0; h < 3; h++) await runRefdataJobs({ ...env }, JAN_15 + h * HOUR, { jobs: stubs() });
    expect(calls).toEqual(['country-check', 'prune']);
  });

  it('keeps a job due while it asks to continue (one invited club per run)', async () => {
    let n = 0;
    const invited = async () => {
      calls.push('invited-sync');
      n++;
      return n < 3 ? { outcome: 'ok', counts: {}, cursor: String(n), again: true } : { outcome: 'ok', counts: {}, cursor: null };
    };
    const jobs = stubs({ 'invited-sync': invited });
    for (let h = 0; h < 7; h++) await runRefdataJobs(cfg, JAN_15 + h * HOUR, { jobs });
    expect(calls.filter((c) => c === 'invited-sync')).toHaveLength(3);
    expect((await states()).get('invited-sync')).toMatchObject({ cursor: null, nextRunAt: Date.UTC(2027, 0, 16, 3) / 1000 });
  });

  it('records an error, keeps going on later runs, and retries at the next due time', async () => {
    const failing = async () => {
      throw new Error('boom: https://secret.test/should-not-log?key=1');
    };
    const r = await runRefdataJobs({ ...env }, JAN_15, { jobs: stubs({ 'country-check': failing }) });
    expect(r).toMatchObject({ job: 'country-check', outcome: 'error' });
    const st = (await states()).get('country-check')!;
    expect(st).toMatchObject({ lastStatus: 'error', nextRunAt: JAN_15 + 6 * HOUR });
    expect(st.lastReason).toContain('boom');
    // The next run moves on to the next due job.
    await runRefdataJobs({ ...env }, JAN_15 + HOUR, { jobs: stubs() });
    expect(calls).toEqual(['prune']);
  });

  it('logs one JSON line with counts, never callsigns or URLs', async () => {
    const leaky = async () => {
      throw new Error('could not fetch https://sheet.test/members.csv for G0ABC');
    };
    await runRefdataJobs(cfg, JAN_15, { jobs: stubs({ 'country-check': leaky }) });
    expect(logs).toHaveLength(1);
    const line = JSON.parse(logs[0]!);
    expect(line).toMatchObject({ event: 'refdata_jobs', job: 'country-check', outcome: 'error' });
    expect(typeof line.ms).toBe('number');
    expect(logs[0]).not.toMatch(/https?:|G0ABC|sheet\.test/);
  });
});
