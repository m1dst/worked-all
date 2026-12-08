/**
 * 007 T014 (US1; FR-001, FR-002, SC-001; research R1): contests move published → open → closed →
 * judging on their dates, on the scheduled tick, audited and on the public changelog.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerContest } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { setupWae, wae2027 } from '../scoring-helpers.js';
import { segmentedRules } from '../results-helpers.js';
import { dueTransitions, runLifecycle } from '../../src/lifecycle/transitions.js';
import { runRefdataJobs } from '../../src/refdata/jobs.js';

const t = (iso: string) => Date.parse(iso) / 1000;
const START = t('2027-01-01T00:00:00Z');
const END = t('2027-12-01T00:00:00Z');
const CLOSE = t('2027-12-05T00:00:00Z');
const status = async (id = 'wae-2027') => (await env.DB.prepare('SELECT status FROM contests WHERE id = ?1').bind(id).first<{ status: string }>())!.status;
const changelog = async (id = 'wae-2027') =>
  (
    await env.DB.prepare("SELECT text FROM changelog_entries WHERE contest_id = ?1 AND kind = 'lifecycle' ORDER BY id").bind(id).all<{ text: string }>()
  ).results.map((r) => r.text);
const audits = async () =>
  (
    await env.DB.prepare("SELECT actor, target, detail_json FROM audit_log WHERE action = 'contest.transition' ORDER BY id").all<{
      actor: string;
      target: string;
      detail_json: string;
    }>()
  ).results.map((r) => ({ ...r, detail: JSON.parse(r.detail_json) as { from: string; to: string; dueAt: number } }));
const version = async () =>
  (await env.DB.prepare("SELECT scores_version AS v FROM contest_versions WHERE contest_id = 'wae-2027'").first<{ v: number }>())?.v ?? 0;

describe('dueTransitions', () => {
  const row = { status: 'published', starts_at: START, ends_at: END, uploads_close_at: CLOSE };
  it('lists every overdue step in order', () => {
    expect(dueTransitions(row, START - 1)).toEqual([]);
    expect(dueTransitions(row, START)).toEqual([{ from: 'published', to: 'open', dueAt: START }]);
    expect(dueTransitions(row, CLOSE).map((s) => s.to)).toEqual(['open', 'closed', 'judging']);
    expect(dueTransitions({ ...row, status: 'judging' }, CLOSE + 99)).toEqual([]);
    expect(dueTransitions({ ...row, status: 'draft' }, CLOSE + 99)).toEqual([]);
    expect(dueTransitions({ ...row, status: 'final' }, CLOSE + 99)).toEqual([]);
  });
  it('equal end and uploads-close give two steps at once', () => {
    expect(dueTransitions({ ...row, status: 'open', uploads_close_at: END }, END).map((s) => s.to)).toEqual(['closed', 'judging']);
  });
});

describe('runLifecycle', () => {
  beforeEach(async () => {
    await resetDb();
    await setupWae(['G4OED']);
    await registerContest(wae2027, 'published');
  });

  it('opens, closes and moves to judging at each date, audited and on the changelog', async () => {
    await runLifecycle(env.DB, START - 1);
    expect(await status()).toBe('published');
    const v0 = await version();
    await runLifecycle(env.DB, START + 5);
    expect(await status()).toBe('open');
    expect(await version()).toBeGreaterThan(v0);
    // Opening records the reference-data versions in force, as registering it open would.
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM contest_refdata_applied WHERE contest_id = 'wae-2027'").first<{ n: number }>())!.n).toBeGreaterThan(
      0,
    );
    expect(await env.DB.prepare("SELECT status FROM contest_refdata WHERE contest_id = 'wae-2027'").first()).toEqual({ status: 'open' });
    await runLifecycle(env.DB, END);
    expect(await status()).toBe('closed');
    expect(await env.DB.prepare("SELECT status FROM contest_refdata WHERE contest_id = 'wae-2027'").first()).toEqual({ status: 'closed' });
    await runLifecycle(env.DB, CLOSE);
    expect(await status()).toBe('judging');
    expect(await changelog()).toEqual([
      'Opened.',
      'Closed: uploads are accepted until 5 December 2027 at 00:00 UTC.',
      'Uploads closed: results are being prepared.',
    ]);
    expect((await audits()).map((a) => [a.actor, a.target, a.detail.from, a.detail.to, a.detail.dueAt])).toEqual([
      ['scheduled', 'wae-2027', 'published', 'open', START],
      ['scheduled', 'wae-2027', 'open', 'closed', END],
      ['scheduled', 'wae-2027', 'closed', 'judging', CLOSE],
    ]);
  });

  it('catches up every overdue step in one run; a repeat run changes nothing', async () => {
    await runLifecycle(env.DB, CLOSE + 3600);
    expect(await status()).toBe('judging');
    expect((await audits()).map((a) => a.detail.to)).toEqual(['open', 'closed', 'judging']);
    await runLifecycle(env.DB, CLOSE + 7200);
    expect((await audits()).length).toBe(3);
    expect((await changelog()).length).toBe(3);
  });

  it('drafts never advance', async () => {
    await registerContest({ ...wae2027, id: 'draft-2027' }, 'draft');
    await runLifecycle(env.DB, CLOSE + 1);
    expect(await status('draft-2027')).toBe('draft');
  });

  it('a segmented contest goes to judging only when the contest’s own uploads close (after every segment)', async () => {
    await registerContest(segmentedRules, 'open');
    await runLifecycle(env.DB, t('2027-07-02T00:00:00Z'));
    expect(await status('seg-2027')).toBe('open');
    await runLifecycle(env.DB, CLOSE);
    expect(await status('seg-2027')).toBe('judging');
  });

  it('costs one query when nothing is due, and runs on the scheduled tick', async () => {
    const counted = countingDb(env.DB);
    await runLifecycle(counted.db, START - 1);
    expect(counted.queries()).toBe(1);
    await runRefdataJobs({ ...env, DB: env.DB } as never, START + 1, { jobs: {} as never });
    expect(await status()).toBe('open');
  });
});
