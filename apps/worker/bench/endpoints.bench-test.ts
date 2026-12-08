/**
 * 004 T079 (FR-034, SC-009): each entrant endpoint, end to end through the Worker in workerd, with
 * 5,000 members and two invited clubs loaded. CPU per request (wall time less the time spent waiting
 * for D1, which is I/O and not billed as Worker CPU; mean of N) must stay within 5 ms, and D1
 * queries within 10. workerd's clock ticks in whole milliseconds, hence the mean.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { client, registerContest, setSetting } from '../test/client.js';
import { countingDb } from '../test/helpers.js';

const N = 30;
const MEMBERS = 5_000;
const call = (i: number) => `M${i % 10}${String.fromCharCode(65 + (i % 26), 65 + (Math.floor(i / 26) % 26), 65 + (Math.floor(i / 676) % 26))}`;
const counties = {
  ...wae2027,
  id: 'counties',
  title: 'Counties',
  entry: { ...wae2027.entry, declarations: [{ id: 'power', label: 'Power', options: ['10W', '100W'], lock: 'on-first-upload' }] },
};

async function loadMembers() {
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < MEMBERS; i++)
    stmts.push(
      env.DB.prepare("INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', ?1, '', 0, 1, 'bench')").bind(call(i)),
    );
  for (let i = 0; i < 100; i++)
    stmts.push(
      env.DB.prepare("INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('invited', ?1, ?2, 0, 1, 'bench')").bind(
        `G${call(i).slice(1)}`,
        i % 2 ? 'ANDOVER' : 'SWINDON',
      ),
    );
  for (let i = 0; i < stmts.length; i += 500) await env.DB.batch(stmts.slice(i, i + 500));
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

interface Measure {
  ms: number;
  wall: number;
  queries: number;
}
async function measure(label: string, prepare: (i: number) => Promise<() => Promise<{ status: number }>>, expectStatus: number): Promise<Measure> {
  const cpu: number[] = [];
  const walls: number[] = [];
  let maxQueries = 0;
  for (let i = 0; i < N; i++) {
    const counted = countingDb(env.DB);
    (globalThis as { __db?: D1Database }).__db = counted.db;
    const act = await prepare(i);
    counted.reset();
    const t0 = performance.now();
    const r = await act();
    const wall = performance.now() - t0;
    walls.push(wall);
    cpu.push(Math.max(0, wall - counted.ioMs()));
    expect(r.status, label).toBe(expectStatus);
    maxQueries = Math.max(maxQueries, counted.queries());
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return { ms: mean(cpu), wall: median(walls), queries: maxQueries };
}

describe('entrant endpoints within the Free plan (SC-009)', () => {
  it('register, sign in, enter, change a declaration and withdraw', { timeout: 120_000 }, async ({ annotate }) => {
    await loadMembers();
    await setSetting('registration.mode', 'lists');
    await registerContest(wae2027, 'open');
    await registerContest(counties, 'open');
    const results: Record<string, Measure> = {};
    const db = () => (globalThis as { __db?: D1Database }).__db!;

    // Each request runs against a query-counting view of the database.
    const withDb = (i: number, path: string, body: unknown, setup?: (c: ReturnType<typeof client>) => Promise<void>) => async () => {
      const c = client();
      const key = (await c.post('/auth/register', { callsign: call(1000 + i) })).json.accessKey as string;
      if (setup) await setup(c);
      return { c, key, path, body };
    };
    const run = (label: string, status: number, make: (i: number) => Promise<{ c: ReturnType<typeof client>; path: string; body: unknown }>) =>
      measure(
        label,
        async (i) => {
          const { c, path, body } = await make(i);
          c.envOverrides = { DB: db() } as never;
          return () => c.post(path, body);
        },
        status,
      );
    results.register = await run('register', 201, async (i) => ({ c: client(), path: '/auth/register', body: { callsign: call(2000 + i) } }));
    results.login = await run('login', 200, async (i) => {
      const s = await withDb(i, '', {})();
      return { c: client(), path: '/auth/login', body: { callsign: call(1000 + i), accessKey: s.key } };
    });
    results.enter = await run('enter', 201, async (i) => {
      const s = await withDb(100 + i, '', {})();
      return { c: s.c, path: '/contests/wae-2027/entry', body: {} };
    });
    results.declaration = await run('declaration', 200, async (i) => {
      const s = await withDb(200 + i, '', {}, async (c) => void (await c.post('/contests/counties/entry', { declarations: { power: '10W' } })))();
      return { c: s.c, path: '/contests/counties/entry/declarations', body: { declarations: { power: '100W' } } };
    });
    results.withdraw = await run('withdraw', 200, async (i) => {
      const s = await withDb(300 + i, '', {}, async (c) => void (await c.post('/contests/wae-2027/entry', {})))();
      return { c: s.c, path: '/contests/wae-2027/entry/withdraw', body: {} };
    });

    for (const [k, v] of Object.entries(results))
      await annotate(`[bench] ${k}: ${v.ms.toFixed(2)} ms CPU (mean of ${N}; wall ${v.wall.toFixed(0)} ms incl. local D1), ${v.queries} D1 queries`);
    for (const [k, v] of Object.entries(results)) {
      expect(v.queries, `${k} queries`).toBeLessThanOrEqual(10);
      expect(v.ms, `${k} ms`).toBeLessThanOrEqual(5);
    }
  });
});
