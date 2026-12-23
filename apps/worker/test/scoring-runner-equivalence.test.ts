/**
 * 039 T026 (SC-005): the runner's results equal a rebuild from scratch. 005's scripted season is
 * scored by the runner instead of the cron, once through its own alarms and once by rounds with a
 * country file applied partway through the queue.
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ctyNewer from '../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { resetDb } from './helpers.js';
import { applyCountry, scriptedSeasonWith, SEASON_END } from './season-005.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { compareResults, rebuildContest, storedContest } from '../src/scoring/rebuild.js';
import type { ScoringRunner } from '../src/scoring/runner.js';

const runner = () => env.SCORING_RUNNER!.get(env.SCORING_RUNNER!.idFromName('scoring'));
const status = () => runInDurableObject(runner(), (o: ScoringRunner) => o.status());
const unfinished = async () =>
  (await env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM rescore_requests WHERE done_at IS NULL) + (SELECT COUNT(*) FROM scoring_jobs WHERE status IN ('pending', 'running')) AS n",
  ).first<{ n: number }>())!.n;

/** The cron replaced by a kick, then the runner's own alarms until the queue is empty. */
async function kickAndSettle(now: number): Promise<void> {
  expect((await runner().kick(now)).running).toBe(true);
  await vi.waitFor(async () => expect(await unfinished()).toBe(0), { timeout: 60_000, interval: 200 });
  await vi.waitFor(async () => expect((await status()).alarm).toBeNull(), { timeout: 10_000 });
}

/** One round now, on `now`'s clock, with the platform's alarm taken away so the test drives the rounds. */
async function round(now: number) {
  await runner().kick(now);
  return runInDurableObject(runner(), async (o: ScoringRunner, state) => {
    await state.storage.deleteAlarm();
    const r = await o.drain(env.DB);
    await state.storage.deleteAlarm();
    return r;
  });
}

async function expectEqualToRebuild(now: number): Promise<void> {
  const ids = (await env.DB.prepare('SELECT id FROM contests ORDER BY id').all<{ id: string }>()).results.map((r) => r.id);
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) {
    const rebuilt = await rebuildContest(env.DB, createD1RefStore(env.DB), id, now);
    expect(compareResults(await storedContest(env.DB, id), rebuilt), id).toEqual([]);
  }
}

beforeEach(async () => {
  await runInDurableObject(runner(), async (_o: ScoringRunner, state) => {
    await state.storage.deleteAlarm();
    await state.storage.deleteAll();
  });
  await resetDb();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('the runner scores as a rebuild does (SC-005)', () => {
  it('after the scripted season, scored through its alarms', async () => {
    await scriptedSeasonWith(kickAndSettle);
    expect(await unfinished()).toBe(0);
    await expectEqualToRebuild(SEASON_END + 60);
  });

  it('with a country file applied partway through the queue', async () => {
    let rounds = 0;
    await scriptedSeasonWith(async (now) => {
      // A few rounds, then Germany back in Europe under a later version, then the rest.
      for (let i = 0; i < 3; i++, rounds++) if (!(await round(now)).again) break;
      expect(await unfinished()).toBeGreaterThan(0);
      await applyCountry(ctyNewer.replace(/=VER\d{8}/, '=VER20271130'), now);
      for (let i = 0; i < 500; i++, rounds++) {
        const r = await round(now);
        if (!r.again && (await unfinished()) === 0) return;
      }
      throw new Error('the runner did not finish in 500 rounds');
    });
    expect(rounds).toBeGreaterThan(3);
    expect(await unfinished()).toBe(0);
    await expectEqualToRebuild(SEASON_END + 60);
    // The second country file mattered: German contacts count again.
    expect(
      (await env.DB.prepare("SELECT COUNT(*) AS n FROM credits WHERE dims_json LIKE '%\"DL\"%' OR key LIKE '%Germany%'").first<{ n: number }>())!.n,
    ).toBeGreaterThan(0);
  });
});
