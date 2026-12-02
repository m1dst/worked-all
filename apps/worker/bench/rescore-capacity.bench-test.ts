/**
 * 005 T050 (SC-005): re-score capacity. Measures contact-contest maps per scheduled step (warm
 * steps map up to 1,000 contacts, steps that first compile the contest up to 500) and the CPU per
 * step, then projects the maps a day at 288 steps (one every 5 minutes).
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import g4oed1200 from '../test/fixtures/logs/g4oed-1200.adi?raw';
import { clearCountryTableCache, clearListSnapshotCache } from '../src/refdata/contest-policy.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { clearContestCache } from '../src/scoring/contest-cache.js';
import { COLD_CONTACTS_PER_STEP, CONTACTS_PER_STEP } from '../src/scoring/limits.js';
import { scoringStep } from '../src/scoring/scheduled.js';
import { client } from '../test/client.js';
import { countingDb } from '../test/helpers.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from '../test/scoring-helpers.js';

const STEPS_A_DAY = 288;

describe('re-score capacity (SC-005)', () => {
  it('maps per step and maps a day', { timeout: 600_000 }, async ({ annotate }) => {
    const calls = ['G4AAX', 'G4BBX', 'G4CCX'];
    await setupWae(calls);
    for (const call of calls) {
      const c = client({ now: NOW });
      expect((await c.post('/auth/register', { callsign: call })).status).toBe(201);
      const { importId } = await upload(c, recordsOf(g4oed1200.replaceAll('G4OED', call)));
      await finishAll(c, importId);
    }
    // A country-file change touching every contact (over-matching prefixes).
    await env.DB.prepare(
      'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'wae-2027\', \'country\', \'{"from":"a","to":"b","prefixes":["D","G","M","2","F","E","I","P","U","R","Z","K","V"],"exact":[]}\', ?1)',
    )
      .bind(NOW)
      .run();
    const store = createD1RefStore(env.DB);
    const steps: { mapped: number; cpu: number; cold: boolean }[] = [];
    for (let i = 0; i < 200; i++) {
      const cold = i % 2 === 0; // alternate, as a cron isolate may or may not be warm
      if (cold) {
        clearContestCache();
        clearCountryTableCache();
        clearListSnapshotCache();
      }
      const counted = countingDb(env.DB);
      const t0 = performance.now();
      const r = await scoringStep(counted.db, createD1RefStore(counted.db), NOW);
      const cpu = Math.max(0, performance.now() - t0 - counted.ioMs());
      if (r.counts.contactsMapped !== undefined) steps.push({ mapped: r.counts.contactsMapped, cpu, cold });
      if (!r.again) break;
    }
    void store;
    const full = (cold: boolean) => steps.filter((s) => s.cold === cold && s.mapped === (cold ? COLD_CONTACTS_PER_STEP : CONTACTS_PER_STEP));
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    const warm = full(false);
    const coldSteps = full(true);
    await annotate(`[bench] warm full steps: ${CONTACTS_PER_STEP} maps, ${avg(warm.map((s) => s.cpu)).toFixed(2)} ms CPU mean (n=${warm.length})`);
    await annotate(
      `[bench] cold full steps: ${COLD_CONTACTS_PER_STEP} maps, ${avg(coldSteps.map((s) => s.cpu)).toFixed(2)} ms CPU mean (n=${coldSteps.length})`,
    );
    for (const share of [1, 0.5, 0]) {
      const perDay = Math.round(STEPS_A_DAY * (share * CONTACTS_PER_STEP + (1 - share) * COLD_CONTACTS_PER_STEP));
      await annotate(`[bench] ${Math.round(share * 100)}% warm steps: ≈ ${perDay.toLocaleString('en-GB')} contact-contest maps a day`);
    }
    expect(steps.length).toBeGreaterThan(0);
  });
});
