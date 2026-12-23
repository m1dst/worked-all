/**
 * 039 T019, T021 (FR-001; contracts/runner.md "wakeScoring"): a write that may queue re-scoring wakes
 * the runner after the response. scripts/ops/scoring-wake.node.test.ts checks that every route that
 * can queue work is covered.
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, type Client } from './client.js';
import { resetDb } from './helpers.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from './scoring-helpers.js';
import type { WorkerEnv } from '../src/env.js';
import { buildRouter } from '../src/http/app.js';
import { addOrganiser } from '../src/organisers/role.js';
import type { ScoringRunner } from '../src/scoring/runner.js';
import { WAKE_PREFIXES, wakesAfter } from '../src/scoring/wake.js';

const runner = () => env.SCORING_RUNNER!.get(env.SCORING_RUNNER!.idFromName('scoring'));
const status = () => runInDurableObject(runner(), (o: ScoringRunner) => o.status());
const withRunner = { SCORING_RUNNER: env.SCORING_RUNNER } as Partial<WorkerEnv>;

beforeEach(async () => {
  await runInDurableObject(runner(), async (_o: ScoringRunner, state) => {
    await state.storage.deleteAlarm();
    await state.storage.deleteAll();
  });
  await resetDb();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('wakesAfter', () => {
  it('is true for a successful write under each covered prefix', () => {
    const paths = [
      '/organiser/contests/x/adjustments',
      '/me/aliases',
      '/me',
      '/contests/wae-2027/entry',
      '/contests/wae-2027/entry/withdraw',
      '/contacts/abc/custom',
      '/imports',
      '/imports/i1/finish',
      '/scoring-jobs/4/step',
    ];
    for (const p of paths)
      for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) for (const s of [200, 201, 204]) expect(wakesAfter(m, p, s), `${m} ${p} ${s}`).toBe(true);
    expect(WAKE_PREFIXES.length).toBe(6);
  });

  it('is false for reads, refusals and failures, and outside the prefixes', () => {
    expect(wakesAfter('GET', '/organiser/contests', 200)).toBe(false);
    expect(wakesAfter('HEAD', '/me', 200)).toBe(false);
    expect(wakesAfter('POST', '/organiser/contests/x/adjustments', 400)).toBe(false);
    expect(wakesAfter('POST', '/organiser/contests/x/adjustments', 403)).toBe(false);
    expect(wakesAfter('POST', '/organiser/contests/x/adjustments', 500)).toBe(false);
    expect(wakesAfter('POST', '/auth/sign-in', 200)).toBe(false);
    expect(wakesAfter('POST', '/public/anything', 200)).toBe(false);
    expect(wakesAfter('POST', '/contests/wae-2027', 200)).toBe(false);
    expect(wakesAfter('POST', '/importsx', 200)).toBe(false);
    expect(wakesAfter('POST', '/meta', 200)).toBe(false);
  });

  it('covers every write route the router has under the covered prefixes', () => {
    const writes = buildRouter()
      .list()
      .map((r) => r.split(' ') as [string, string])
      .filter(([m]) => m !== 'GET' && m !== 'HEAD');
    const under = writes.filter(([, p]) => /^\/(organiser|me|contacts|imports|scoring-jobs)(\/|$)|^\/contests\/[^/]+\/entry/.test(p));
    expect(under.length).toBeGreaterThan(40);
    for (const [m, p] of under) expect(wakesAfter(m, p.replace(/:\w+/g, 'x1'), 200), `${m} ${p}`).toBe(true);
  });
});

describe('the wake after a request (039 T021)', () => {
  let organiser: Client;
  let fingerprint: string;

  beforeEach(async () => {
    await setupWae(['G4OED', 'M0TST']);
    const { c } = await registerAs('G4OED', { now: NOW });
    const { importId } = await upload(c, recordsOf(g4oed1200));
    await finishAll(c, importId);
    await env.DB.prepare("UPDATE contests SET status = 'judging' WHERE id = 'wae-2027'").run();
    fingerprint = (await env.DB.prepare("SELECT fingerprint FROM credits WHERE contest_id = 'wae-2027' AND board = 'overall' LIMIT 1").first<{
      fingerprint: string;
    }>())!.fingerprint;
    ({ c: organiser } = await registerAs('M0TST', { now: NOW, env: withRunner }));
    await addOrganiser(env.DB, { callsign: 'M0TST', actor: 'organiser:cli', reason: 'test', now: NOW });
  });

  const disallow = (c: Client, body: Record<string, unknown> = {}) =>
    c.post('/organiser/contests/wae-2027/adjustments', {
      kind: 'disallow',
      callsign: 'G4OED',
      fingerprint,
      publicReason: 'Not in the log of the other station',
      reason: 'test',
      ...body,
    });

  it("a disallowance through the organiser's route wakes the runner", async () => {
    const r = await disallow(organiser);
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    // The alarm the kick armed runs at once in the test pool; its round shows it was woken.
    await vi.waitFor(async () => expect((await status()).invocations).toBeGreaterThanOrEqual(1), { timeout: 10_000 });
    await vi.waitFor(async () => expect((await status()).alarm).toBeNull(), { timeout: 10_000 });
    // On the request's clock.
    expect((await status()).offset).toBeGreaterThan(0);
  });

  it('a refused request does not wake it', async () => {
    const r = await disallow(organiser, { publicReason: '' });
    expect(r.status).toBe(400);
    expect(await status()).toMatchObject({ alarm: null, invocations: 0, kickedAt: null });
  });

  it('a kick that throws still gives the route its own response', async () => {
    organiser.envOverrides = {
      SCORING_RUNNER: {
        idFromName: () => ({}),
        get: () => ({
          kick: async () => {
            throw new Error('runner down');
          },
        }),
      },
    } as unknown as Partial<WorkerEnv>;
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const r = await disallow(organiser);
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    expect(log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('wake_failed'))).toEqual(['{"event":"scoring_runner_wake_failed"}']);
  });
});
