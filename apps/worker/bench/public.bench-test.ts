/**
 * 006 T037 (SC-004): the public endpoints, end to end through the Worker in workerd, with 200
 * entrants in each of three contests (WAE 2027; Worked All Squares 2023 and Worked All Members 2022
 * with 17 boards, both moved to 2027) and two archived schemes. CPU = wall time less time waiting
 * for D1 (I/O, not billed), as 004 T079.
 *
 * States per endpoint:
 *  - cold: nothing cached anywhere (isolate caches and `public_cache` emptied), so the page is built;
 *  - write: the first view after a score write in the page's contest (Members for the home page and
 *    the Hall of Fame) in a warm isolate, so the page and anything it shares (the standings) are rebuilt;
 *  - later (entrant pages): a view after the same write once another entrant's page has rebuilt
 *    the shared standings, so only this page is rebuilt from the cached parts;
 *  - stored: a new isolate, so the version and the stored JSON are read from D1;
 *  - memo: the same isolate again, so only the version is read.
 * Budgets: median CPU ≤ 8 ms in every state, ≤ 45 D1 queries, and on a hit (stored or memo)
 * ≤ 3 queries. Rows read are projected for 10,000 views and 200 score writes a day (SC-004).
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import was2023 from '../../../contests/presets/was-2023.json';
import wam2022 from '../../../contests/presets/wam-2022.json';
import g4oed1200 from '../test/fixtures/logs/g4oed-1200.adi?raw';
import wac2015 from '../test/fixtures/archive/wac-2015.json';
import wam2016 from '../test/fixtures/archive/wam-2016.json';
import { validateArchive } from '@worked-all/refdata';
import { importArchive } from '../src/archive/store.js';
import { clearPublicMemo } from '../src/public/cache.js';
import { bumpScoresStmt } from '../src/public/versions.js';
import { clearCountryTableCache, clearListSnapshotCache } from '../src/refdata/contest-policy.js';
import { clearContestCache } from '../src/scoring/contest-cache.js';
import { client, registerContest } from '../test/client.js';
import { countingDb } from '../test/helpers.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload } from '../test/scoring-helpers.js';

const ENTRANTS = 200;
const N = 15;
const call = (i: number) => `M${i % 10}${String.fromCharCode(65 + (i % 26), 65 + (Math.floor(i / 26) % 26), 65 + (Math.floor(i / 676) % 26))}`;
const to2027 = <T extends { period: { start: string; end: string; uploadsCloseAt: string } }>(c: T, id: string) => ({
  ...c,
  id,
  period: { ...c.period, start: c.period.start.replace(/^\d{4}/, '2027'), end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
});
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

interface Measure {
  ms: number;
  max: number;
  queries: number;
  rowsRead: number;
  heaviest: { sql: string; rowsRead: number }[];
}

const CONTESTS = ['wae-2027', 'was-test', 'wam-test'];
type State = 'cold' | 'write' | 'later' | 'stored' | 'memo';
const contestOf = (path: string) => /^\/contests\/([^/]+)/.exec(path)?.[1] ?? 'wam-test';
async function reset(state: State, c: ReturnType<typeof client>, path: string, warmUp?: string) {
  if (state === 'cold') {
    await env.DB.prepare('DELETE FROM public_cache').run();
    clearContestCache();
    clearCountryTableCache();
    clearListSnapshotCache();
  }
  if (state === 'write' || state === 'later') await bumpScoresStmt(env.DB, contestOf(path), NOW).run();
  if (state === 'later' && warmUp) expect((await c.get(warmUp)).status, warmUp).toBe(200);
  if (state === 'cold' || state === 'stored') clearPublicMemo();
}

async function measure(path: string, state: State, warmUp?: string): Promise<Measure> {
  const c = client({ now: NOW });
  // Warm the page once so the other states have something to hit.
  if (state !== 'cold') expect((await c.get(path)).status, path).toBe(200);
  const cpu: number[] = [];
  let queries = 0;
  let rowsRead = 0;
  let heaviest: Measure['heaviest'] = [];
  for (let i = 0; i < N; i++) {
    await reset(state, c, path, warmUp);
    const counted = countingDb(env.DB);
    c.envOverrides = { DB: counted.db } as never;
    const t0 = performance.now();
    const r = await c.get(path);
    cpu.push(Math.max(0, performance.now() - t0 - counted.ioMs()));
    c.envOverrides = {} as never;
    expect(r.status, path).toBe(200);
    queries = Math.max(queries, counted.queries());
    if (counted.rowsRead() >= rowsRead) heaviest = counted.heaviest();
    rowsRead = Math.max(rowsRead, counted.rowsRead());
  }
  return { ms: median(cpu), max: Math.max(...cpu), queries, rowsRead, heaviest };
}

async function seedEntrants() {
  const g4oed = await playerId('G4OED');
  const stmts: D1PreparedStatement[] = [];
  for (let i = 1; i < ENTRANTS; i++)
    stmts.push(env.DB.prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', 0, 0)").bind(call(i)));
  for (let i = 0; i < stmts.length; i += 500) await env.DB.batch(stmts.slice(i, i + 500));
  for (const id of CONTESTS) {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO entries (contest_id, player_id, status, grp, entered_at, entered_by, first_upload_at, updated_at)
         SELECT ?1, p.id, 'active', CASE p.id % 3 WHEN 0 THEN 'SWINDON' WHEN 1 THEN 'ANDOVER' ELSE NULL END, 0, 'entrant', 0, 0 FROM players p WHERE p.id <> ?2`,
      ).bind(id, g4oed),
      // Every other entrant's score is a share of G4OED's, so the boards hold realistic breakdowns.
      env.DB.prepare(
        `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
         SELECT s.contest_id, s.board, p.id, ROUND(s.total * (p.id % 97) / 97.0), s.entities * (p.id % 97) / 97, s.credits * (p.id % 97) / 97, s.reached_at + p.id, NULL,
                s.breakdown_json, s.bonuses_json, s.versions_json, s.engine_version, s.rules_hash, s.computed_at
           FROM scores s JOIN players p ON p.id <> s.player_id WHERE s.contest_id = ?1 AND s.player_id = ?2`,
      ).bind(id, g4oed),
    ]);
  }
}

describe('public pages within the Free plan (SC-004)', () => {
  it('home, contest, board, entrant, rules and Hall of Fame: cold, after a write, and cached', { timeout: 300_000 }, async ({ annotate }) => {
    // The stations G4OED's log works are members too, so Worked All Members scores on every board.
    const records = recordsOf(g4oed1200);
    const worked = [...new Set(records.map((r) => r.call.toUpperCase()))].filter((x) => x !== 'G4OED');
    await setupWae([...new Set(['G4OED', ...worked, ...Array.from({ length: ENTRANTS }, (_, i) => call(i))])]);
    await registerContest(to2027(was2023, 'was-test'), 'open');
    await registerContest(to2027(wam2022, 'wam-test'), 'open');
    const c = client({ now: NOW });
    expect((await c.post('/auth/register', { callsign: 'G4OED' })).status).toBe(201);
    const { importId } = await upload(c, records);
    await finishAll(c, importId);
    await seedEntrants();
    for (const a of [wac2015, wam2016]) {
      const v = validateArchive(a);
      if (!v.ok) throw new Error('fixture');
      await importArchive(env.DB, v.archive, { actor: 'bench', reason: 'bench', now: NOW });
    }
    const boards = (
      await env.DB.prepare("SELECT board, COUNT(*) AS n FROM scores WHERE contest_id = 'wam-test' GROUP BY board ORDER BY n DESC").all<{
        board: string;
        n: number;
      }>()
    ).results;
    expect(boards.length).toBeGreaterThanOrEqual(10);
    expect(boards[0]!.n).toBe(ENTRANTS);

    const ENDPOINTS: Record<string, string> = {
      home: '/home',
      'contest (Members)': '/contests/wam-test',
      'activity (Members)': '/contests/wam-test/activity',
      'board (Members, 200 entrants)': `/contests/wam-test/boards/${boards[0]!.board}`,
      'board (WAE overall)': '/contests/wae-2027/boards/overall',
      'entrant (WAE, G4OED)': '/contests/wae-2027/entrants/G4OED',
      'entrant (Members, G4OED)': '/contests/wam-test/entrants/G4OED',
      'rules (Members)': '/contests/wam-test/rules',
      'Hall of Fame': '/hall-of-fame',
    };
    const results: Record<string, Measure> = {};
    for (const [name, path] of Object.entries(ENDPOINTS)) {
      for (const state of ['cold', 'write', 'stored', 'memo'] as const) results[`${name}, ${state}`] = await measure(path, state);
      // Another entrant's page in the same contest rebuilds the shared standings first.
      if (name.startsWith('entrant')) results[`${name}, later`] = await measure(path, 'later', path.replace('G4OED', call(5)));
    }

    for (const [name, m] of Object.entries(results))
      await annotate(
        `[bench] ${name}: ${m.ms.toFixed(2)} ms CPU (median; max ${m.max.toFixed(2)}), ${m.queries} D1 queries, ${m.rowsRead} rows read` +
          (m.rowsRead > 500 ? ` (heaviest: ${m.heaviest.map((h) => `${h.rowsRead} ${h.sql.slice(0, 160)}`).join(' | ')})` : ''),
      );

    // SC-004: 10,000 views and 200 score writes a day (each entrant uploading once). A write
    // changes one contest; pessimistically it is the busiest (Members, 17 boards) and every shared
    // page of it is viewed, so rebuilt, after every write: home, overview (which rebuilds the shared
    // standings), activity and all 17 boards. Every view is counted as an entrant page rebuilt from
    // the cached parts, the dearest view that isn't one of those shared rebuilds.
    const r = (k: string) => results[k]!.rowsRead;
    const perWrite = r('home, write') + r('contest (Members), write') + r('activity (Members), write') + 17 * r('board (Members, 200 entrants), write');
    const perView = Math.max(
      ...Object.entries(results)
        .filter(([k]) => k.endsWith('later') || k.endsWith('stored') || k.endsWith('memo'))
        .map(([, m]) => m.rowsRead),
    );
    const perDay = 200 * perWrite + 10_000 * perView;
    const written = 200 * (3 + 17) + 10_000;
    await annotate(
      `[bench] a day of 10,000 views and 200 writes: ${perWrite.toLocaleString('en-GB')} rows a write, ${perView} a view, ≤ ${perDay.toLocaleString('en-GB')} rows read (${((perDay / 5_000_000) * 100).toFixed(1)}% of 5,000,000); ≤ ${written.toLocaleString('en-GB')} cache rows written (${((written / 100_000) * 100).toFixed(1)}% of 100,000)`,
    );

    for (const [name, m] of Object.entries(results)) {
      expect(m.ms, `${name} CPU`).toBeLessThanOrEqual(8);
      expect(m.queries, `${name} queries`).toBeLessThanOrEqual(name.endsWith('stored') || name.endsWith('memo') ? 3 : 45);
    }
    expect(perDay).toBeLessThan(5_000_000);
  });
});
