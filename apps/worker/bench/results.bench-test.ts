/**
 * 007 T046 (SC-007; FR-033): results, certificates and the lifecycle step within the Free plan, end
 * to end through the Worker in workerd, with Worked All Members 2022 (17 boards) moved to 2027 and
 * 200 entrants finalised. CPU = wall time less time waiting for D1, as 004 T079. Also measures the
 * rows a finalisation and a correction write (they run in the organiser's command, not a request).
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import wam2022 from '../../../contests/presets/wam-2022.json';
import g4oed1200 from '../test/fixtures/logs/g4oed-1200.adi?raw';
import { clearPublicMemo } from '../src/public/cache.js';
import { clearCountryTableCache, clearListSnapshotCache } from '../src/refdata/contest-policy.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { clearContestCache } from '../src/scoring/contest-cache.js';
import { runLifecycle } from '../src/lifecycle/transitions.js';
import { makeAdjustment } from '../src/results/adjust.js';
import { correct } from '../src/results/correct.js';
import { finalise } from '../src/results/finalise.js';
import { client, registerContest } from '../test/client.js';
import { countingDb } from '../test/helpers.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload } from '../test/scoring-helpers.js';

const ENTRANTS = 200;
const N = 15;
const call = (i: number) => `M${i % 10}${String.fromCharCode(65 + (i % 26), 65 + (Math.floor(i / 26) % 26), 65 + (Math.floor(i / 676) % 26))}`;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const ID = 'wam-test';
const AFTER = Date.UTC(2027, 11, 20) / 1000;

interface Measure {
  ms: number;
  max: number;
  queries: number;
  rowsRead: number;
}
type State = 'cold' | 'stored' | 'memo';

async function measure(path: string, state: State, who = client({ now: AFTER })): Promise<Measure> {
  if (state !== 'cold') expect((await who.get(path)).status, path).toBe(200);
  const cpu: number[] = [];
  let queries = 0;
  let rowsRead = 0;
  for (let i = 0; i < N; i++) {
    if (state === 'cold') {
      await env.DB.prepare('DELETE FROM public_cache').run();
      clearContestCache();
      clearCountryTableCache();
      clearListSnapshotCache();
    }
    if (state !== 'memo') clearPublicMemo();
    const counted = countingDb(env.DB);
    who.envOverrides = { DB: counted.db } as never;
    const t0 = performance.now();
    const r = await who.get(path);
    cpu.push(Math.max(0, performance.now() - t0 - counted.ioMs()));
    who.envOverrides = {} as never;
    expect(r.status, path).toBe(200);
    queries = Math.max(queries, counted.queries());
    rowsRead = Math.max(rowsRead, counted.rowsRead());
  }
  return { ms: median(cpu), max: Math.max(...cpu), queries, rowsRead };
}

describe('results within the Free plan (SC-007)', () => {
  it('finalising, a correction, and the results, certificate and verification requests', { timeout: 300_000 }, async ({ annotate }) => {
    const records = recordsOf(g4oed1200);
    const worked = [...new Set(records.map((r) => r.call.toUpperCase()))].filter((x) => x !== 'G4OED');
    await setupWae([...new Set(['G4OED', ...worked, ...Array.from({ length: ENTRANTS }, (_, i) => call(i))])]);
    await registerContest(
      { ...wam2022, id: ID, period: { ...wam2022.period, start: '2027-01-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' } },
      'open',
    );
    const c = client({ now: NOW });
    expect((await c.post('/auth/register', { callsign: 'G4OED' })).status).toBe(201);
    const { importId } = await upload(c, records);
    await finishAll(c, importId);
    const g4oed = await playerId('G4OED');
    const stmts: D1PreparedStatement[] = [];
    for (let i = 1; i < ENTRANTS; i++)
      stmts.push(env.DB.prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', 0, 0)").bind(call(i)));
    await env.DB.batch(stmts);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO entries (contest_id, player_id, status, grp, entered_at, entered_by, first_upload_at, updated_at)
         SELECT ?1, p.id, 'active', NULL, 0, 'entrant', 0, 0 FROM players p WHERE p.id <> ?2`,
      ).bind(ID, g4oed),
      env.DB.prepare(
        `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
         SELECT s.contest_id, s.board, p.id, ROUND(s.total * (p.id % 97) / 97.0), s.entities * (p.id % 97) / 97, s.credits * (p.id % 97) / 97, s.reached_at + p.id, NULL,
                s.breakdown_json, s.bonuses_json, s.versions_json, s.engine_version, s.rules_hash, s.computed_at
           FROM scores s JOIN players p ON p.id <> s.player_id WHERE s.contest_id = ?1 AND s.player_id = ?2`,
      ).bind(ID, g4oed),
    ]);

    // The lifecycle step on a quiet tick (nothing due): one query.
    const quiet = countingDb(env.DB);
    await runLifecycle(quiet.db, Date.UTC(2027, 5, 1) / 1000);
    await annotate(`[bench] lifecycle step, nothing due: ${quiet.queries()} D1 query`);
    expect(quiet.queries()).toBe(1);
    await runLifecycle(env.DB, AFTER); // open → closed → judging

    // Finalising (in the organiser's command): rows written.
    const fin = countingDb(env.DB);
    const plan = await finalise(fin.db, { contestId: ID, actor: 'bench', reason: 'bench', now: AFTER });
    await annotate(
      `[bench] finalise (Members, 17 boards, ${ENTRANTS} entrants): ${plan.rows.length} table rows, ${plan.awards.length} award rows, ${plan.certificates.length} certificates; ${fin.rowsWritten()} rows written (${((fin.rowsWritten() / 100_000) * 100).toFixed(1)}% of 100,000), ${fin.queries()} D1 queries`,
    );
    expect(fin.rowsWritten()).toBeLessThanOrEqual(10_000);

    // A correction: one entrant's points.
    await makeAdjustment(env.DB, {
      contestId: ID,
      callsign: call(7),
      kind: 'points',
      board: plan.rows[0]!.board,
      amount: 3,
      publicReason: 'Appeal',
      actor: 'bench',
      reason: 'bench',
      now: AFTER,
    });
    const cor = countingDb(env.DB);
    await correct(cor.db, createD1RefStore(env.DB), { contestId: ID, actor: 'bench', reason: 'bench', note: 'Appeal upheld.', now: AFTER });
    await annotate(`[bench] correction (revision 2): ${cor.rowsWritten()} rows written (${((cor.rowsWritten() / 100_000) * 100).toFixed(1)}% of 100,000)`);
    expect(cor.rowsWritten()).toBeLessThanOrEqual(10_000);

    const award = (await env.DB.prepare("SELECT ref FROM certificates WHERE kind = 'award' AND superseded_in IS NULL LIMIT 1").first<{ ref: string }>())!.ref;
    const board = plan.rows[0]!.board;
    const results: Record<string, Measure> = {};
    for (const [name, path] of Object.entries({
      'results summary': `/contests/${ID}/results`,
      'results board, 200 rows': `/contests/${ID}/results/boards/${board}`,
      'leaderboard (final, from the record)': `/contests/${ID}/boards/${board}`,
    }))
      for (const s of ['cold', 'stored', 'memo'] as const) results[`${name}, ${s}`] = await measure(path, s);
    for (const [name, path] of Object.entries({ certificate: `/certificates/${award}`, verification: `/verify/${award}` }))
      results[name] = await measure(path, 'cold');

    for (const [name, m] of Object.entries(results))
      await annotate(`[bench] ${name}: ${m.ms.toFixed(2)} ms CPU (median; max ${m.max.toFixed(2)}), ${m.queries} D1 queries, ${m.rowsRead} rows read`);
    for (const [name, m] of Object.entries(results)) {
      expect(m.ms, `${name} CPU`).toBeLessThanOrEqual(8);
      expect(m.queries, `${name} queries`).toBeLessThanOrEqual(name.endsWith('stored') || name.endsWith('memo') ? 3 : 45);
    }
  });
});
