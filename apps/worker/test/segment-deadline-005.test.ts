/**
 * 007 T009 (FR-004; research R3): a segment's own upload deadline on every scoring path. Arrival
 * is `contacts.created_at`, kept when the same contact is sent again.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { client, registerAs } from './client.js';
import { resetDb } from './helpers.js';
import { segmentedContest } from './results-helpers.js';
import { finishAll, NOW, recordsOf, upload } from './scoring-helpers.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { applyRebuild, compareResults, rebuildContest, storedContest } from '../src/scoring/rebuild.js';
import { runScoringUntilIdle } from './season-005.js';

const JUNE_15 = Date.UTC(2027, 5, 15, 12) / 1000;
const records = recordsOf(g4oed1200);
const firstHalf = records.filter((r) => r.date < '20270615');
const p1Credits = async () =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM credits WHERE contest_id = 'seg-2027' AND board = 'p1'").first<{ n: number }>())!.n;
const p2Credits = async () =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM credits WHERE contest_id = 'seg-2027' AND board = 'p2'").first<{ n: number }>())!.n;

async function agreesWithRebuild(now: number) {
  await runScoringUntilIdle(now);
  const rebuilt = await rebuildContest(env.DB, createD1RefStore(env.DB), 'seg-2027', now);
  expect(compareResults(await storedContest(env.DB, 'seg-2027'), rebuilt)).toEqual([]);
}

describe('segment upload deadlines (FR-004)', () => {
  beforeEach(async () => {
    await resetDb();
    await segmentedContest(['G4OED']);
  });

  it('contacts first sent after Period 1 closed count only in Period 2', async () => {
    const { c } = await registerAs('G4OED', { now: NOW });
    const { importId } = await upload(c, records);
    await finishAll(c, importId);
    expect(await p1Credits()).toBe(0);
    expect(await p2Credits()).toBeGreaterThan(0);
    await agreesWithRebuild(NOW);
  });

  it('contacts sent before the deadline count, and still count when sent again later', async () => {
    const { c, key } = await registerAs('G4OED', { now: JUNE_15 });
    const early = await upload(c, firstHalf);
    await finishAll(c, early.importId);
    const before = await p1Credits();
    expect(before).toBeGreaterThan(0);

    // Six months later: a new session (the first has expired).
    const later = client({ now: NOW });
    expect((await later.post('/auth/login', { callsign: 'G4OED', accessKey: key })).status).toBe(200);
    const again = await upload(later, records);
    await finishAll(later, again.importId);
    expect(await p1Credits()).toBe(before);
    expect(await p2Credits()).toBeGreaterThan(0);
    await agreesWithRebuild(NOW);
  });
});

describe('the engine version bump (research R3, docs/results.md)', () => {
  it('lists scores from the previous engine as stale; a rebuild differs only in the version and clears them', async () => {
    await resetDb();
    const { setupWae } = await import('./scoring-helpers.js');
    const { ENGINE_VERSION } = await import('@worked-all/rules-engine');
    const { staleScores } = await import('../src/scoring/rebuild.js');
    await setupWae(['G4OED']);
    const { c } = await registerAs('G4OED', { now: NOW });
    const { importId } = await upload(c, records);
    await finishAll(c, importId);
    await env.DB.prepare("UPDATE scores SET engine_version = '0.4.0'").run();
    const hash = (await env.DB.prepare("SELECT rules_hash AS h FROM contests WHERE id = 'wae-2027'").first<{ h: string }>())!.h;
    expect((await staleScores(env.DB, 'wae-2027', ENGINE_VERSION, hash)).length).toBeGreaterThan(0);
    // Only the engine version differs; applying the rebuild records the new one.
    const rebuilt = await rebuildContest(env.DB, createD1RefStore(env.DB), 'wae-2027', NOW);
    const diffs = compareResults(await storedContest(env.DB, 'wae-2027'), rebuilt);
    expect(diffs.length).toBeGreaterThan(0);
    for (const d of diffs) {
      expect(d.what).toBe('score');
      const withoutVersion = (json: unknown) => {
        const o = JSON.parse(json as string) as Record<string, unknown>;
        delete o.engineVersion;
        return o;
      };
      expect(withoutVersion(d.stored)).toEqual(withoutVersion(d.rebuilt));
    }
    await applyRebuild(env.DB, rebuilt, NOW);
    expect(await staleScores(env.DB, 'wae-2027', ENGINE_VERSION, hash)).toEqual([]);
    expect(compareResults(await storedContest(env.DB, 'wae-2027'), await rebuildContest(env.DB, createD1RefStore(env.DB), 'wae-2027', NOW))).toEqual([]);
  });
});
