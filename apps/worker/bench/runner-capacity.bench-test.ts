/**
 * ADR-0041 check 3, spec 039 T027 (SC-002, SC-003): re-score capacity through the scoring runner.
 * Each case uploads the 1,200-contact fixture once per entrant and copies it in the database (times
 * shifted a second, fingerprints made unique) to the case's size, then queues a country-file change
 * touching every contact. The runner's rounds are run one after another, as the platform would 1 s
 * apart, and the simulated drain time is each round's measured time plus 1 s.
 *
 * Asserts: a 20,000-contact re-score within 60 s and a 200,000-contact one within 15 minutes; at most
 * 40 queries a round; rows read counted by the runner equal to D1's own summed `meta.rows_read`. The
 * printed figures go into docs/FREE_TIER_BUDGET.md.
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import g4oed1200 from '../test/fixtures/logs/g4oed-1200.adi?raw';
import { clearCountryTableCache, clearListSnapshotCache } from '../src/refdata/contest-policy.js';
import { clearContestCache } from '../src/scoring/contest-cache.js';
import { SCORING_READS_PER_DAY, SCORING_ROWS_PER_DAY } from '../src/scoring/limits.js';
import {
  RUNNER_CONTACTS_PER_STEP,
  RUNNER_DAILY_INVOCATIONS,
  RUNNER_NEXT_MS,
  RUNNER_QUERY_BUDGET,
  RUNNER_STEP_QUERIES,
  type ScoringRunner,
} from '../src/scoring/runner.js';
import { client } from '../test/client.js';
import { countingDb, resetDb } from '../test/helpers.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from '../test/scoring-helpers.js';

const clearUsage = () => env.DB.prepare('DELETE FROM usage_daily').run();

/** Copies the player's contacts `copies - 1` times, a second later each time, with unique fingerprints. */
async function multiply(playerId: number, copies: number): Promise<void> {
  const cols = (await env.DB.prepare("SELECT name FROM pragma_table_info('contacts')").all<{ name: string }>()).results.map((r) => r.name);
  const select = cols.map((c) => (c === 'fingerprint' ? "fingerprint || '~' || ?2" : c === 'qso_at' ? 'qso_at + ?2' : c)).join(', ');
  for (let k = 1; k < copies; k++)
    await env.DB.prepare(`INSERT INTO contacts (${cols.join(', ')}) SELECT ${select} FROM contacts WHERE player_id = ?1 AND fingerprint NOT LIKE '%~%'`)
      .bind(playerId, k)
      .run();
}

async function seed(entrants: number, perEntrant: number): Promise<number> {
  await resetDb();
  const calls = Array.from({ length: entrants }, (_, i) => `G4${String.fromCharCode(65 + i)}AX`);
  await setupWae(calls);
  for (const call of calls) {
    const c = client({ now: NOW });
    expect((await c.post('/auth/register', { callsign: call })).status).toBe(201);
    await clearUsage();
    const { importId } = await upload(c, recordsOf(g4oed1200.replaceAll('G4OED', call)));
    await finishAll(c, importId);
    const pid = (await env.DB.prepare('SELECT id FROM players WHERE callsign = ?1').bind(call).first<{ id: number }>())!.id;
    const base = (await env.DB.prepare('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1').bind(pid).first<{ n: number }>())!.n;
    await multiply(pid, Math.ceil(perEntrant / base));
  }
  await env.DB.prepare('DELETE FROM scoring_jobs').run();
  await clearUsage();
  await env.DB.prepare(
    'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'wae-2027\', \'country\', \'{"from":"a","to":"b","prefixes":["D","G","M","2","F","E","I","P","U","R","Z","K","V"],"exact":[]}\', ?1)',
  )
    .bind(NOW)
    .run();
  return (await env.DB.prepare('SELECT COUNT(*) AS n FROM contacts').first<{ n: number }>())!.n;
}

interface Round {
  outcome: string;
  mapped: number;
  queries: number;
  rowsRead: number;
  d1RowsRead: number;
  rowsWritten: number;
  wall: number;
  cpu: number;
}

async function drainAll(): Promise<Round[]> {
  clearContestCache();
  clearCountryTableCache();
  clearListSnapshotCache();
  const stub = env.SCORING_RUNNER!.get(env.SCORING_RUNNER!.idFromName('scoring'));
  // Alarms really fire in the test pool: the bench runs each round itself and deletes the alarm the
  // runner sets, in the same call (the object handles one call at a time).
  await runInDurableObject(stub, async (o: ScoringRunner, state) => {
    await state.storage.deleteAll();
    await o.kick(NOW);
    await state.storage.deleteAlarm();
  });
  const rounds: Round[] = [];
  for (let i = 0; i < 5000; i++) {
    const counted = countingDb(env.DB);
    const t0 = performance.now();
    const r = await runInDurableObject(stub, async (o: ScoringRunner, state) => {
      const out = await o.drain(counted.db);
      await state.storage.deleteAlarm();
      return out;
    });
    const wall = performance.now() - t0;
    rounds.push({
      outcome: r.outcome,
      mapped: r.mapped,
      queries: r.queries,
      rowsRead: r.rowsRead,
      d1RowsRead: counted.rowsRead(),
      rowsWritten: counted.rowsWritten(),
      wall,
      cpu: Math.max(0, wall - counted.ioMs()),
    });
    expect(r.outcome).not.toBe('error');
    if (!r.again) break;
  }
  return rounds;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const fmt = (n: number) => Math.round(n).toLocaleString('en-GB');

describe('re-score capacity through the scoring runner (039 T027)', () => {
  for (const c of [
    { contacts: 20_000, entrants: 1, within: 60, label: '60 s' },
    { contacts: 200_000, entrants: 10, within: 15 * 60, label: '15 minutes' },
  ])
    it(`re-scores ${fmt(c.contacts)} contacts within ${c.label}`, { timeout: 3_600_000 }, async ({ annotate }) => {
      const contacts = await seed(c.entrants, c.contacts / c.entrants);
      expect(contacts).toBeGreaterThanOrEqual(c.contacts);
      const rounds = await drainAll();
      const left = await env.DB.prepare(
        "SELECT (SELECT COUNT(*) FROM scoring_jobs WHERE status IN ('pending', 'running')) AS jobs, (SELECT COUNT(*) FROM rescore_requests WHERE done_at IS NULL) AS requests",
      ).first<{ jobs: number; requests: number }>();
      expect(left).toEqual({ jobs: 0, requests: 0 });

      const mapped = sum(rounds.map((r) => r.mapped));
      const simulated = (sum(rounds.map((r) => r.wall)) + (rounds.length - 1) * RUNNER_NEXT_MS) / 1000;
      const read = sum(rounds.map((r) => r.d1RowsRead));
      const written = sum(rounds.map((r) => r.rowsWritten));
      const maxQueries = Math.max(...rounds.map((r) => r.queries));
      const maxCpu = Math.max(...rounds.map((r) => r.cpu));
      const perRound = mapped / Math.max(1, rounds.filter((r) => r.mapped > 0).length);

      await annotate(
        `[bench] ${fmt(contacts)} contacts: ${rounds.length} rounds, ${fmt(mapped)} maps (step ${fmt(RUNNER_CONTACTS_PER_STEP)}, ${fmt(perRound)} a round that maps); ≈ ${simulated.toFixed(1)} s to drain (work plus ${RUNNER_NEXT_MS} ms between rounds)`,
      );
      await annotate(
        `[bench] queries: at most ${maxQueries} a round (budget ${RUNNER_QUERY_BUDGET}, ${RUNNER_STEP_QUERIES} kept for a step); heaviest round ${maxCpu.toFixed(0)} ms CPU on this machine`,
      );
      await annotate(
        `[bench] rows: ${fmt(read)} read (${((read / Math.max(1, mapped)) * 1000).toFixed(0)} per 1,000 maps), ${fmt(written)} written; a day allows ≈ ${fmt(
          (SCORING_READS_PER_DAY / Math.max(1, read)) * mapped,
        )} maps by the ${fmt(SCORING_READS_PER_DAY)}-row read guard, ≈ ${fmt((SCORING_ROWS_PER_DAY / Math.max(1, written)) * mapped)} by the write guard, ≈ ${fmt(
          RUNNER_DAILY_INVOCATIONS * perRound,
        )} by ${fmt(RUNNER_DAILY_INVOCATIONS)} rounds`,
      );

      expect(simulated).toBeLessThanOrEqual(c.within);
      expect(maxQueries).toBeLessThanOrEqual(RUNNER_QUERY_BUDGET);
      // The runner's own count of rows read is D1's: every round, every query.
      for (const r of rounds) expect(r.rowsRead).toBe(r.d1RowsRead);
      expect(read).toBeGreaterThan(contacts);
    });
});
