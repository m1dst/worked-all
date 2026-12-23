/** 032 T031, T036: the `qrz` scheduled job (contracts/job.md; research R1, R6, R7; FR-012–FR-014, SC-002). */
import { env, runInDurableObject } from 'cloudflare:test';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { backOff, PULL_JITTER, qrzDue, qrzJob, type QrzJobDeps } from '../../src/qrz/job.js';
import { keyHash, sealKey } from '../../src/qrz/keys.js';
import { QRZ_PAGE } from '../../src/qrz/pull.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { runRefdataJobs, type JobHandlers } from '../../src/refdata/jobs.js';
import type { ScoringRunner } from '../../src/scoring/runner.js';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { NOW, playerId, setupWae, upload } from '../scoring-helpers.js';

const E = env as unknown as WorkerEnv;
const db = () => env.DB;
const DAY = 86_400;
const LINES = g4oed1200.split(/<EOH>/i)[1]!.trim().split(/\r?\n/);

/** A stand-in for QRZ: one logbook per key, records numbered from 1 by log id. */
function fakeQrz(books: Record<string, string[]>, o: { refuse?: boolean; down?: boolean; changed?: number[]; ids?: number[] } = {}) {
  const calls: { key: string; option: string }[] = [];
  const fetch = (async (_url: string, init: RequestInit): Promise<Response> => {
    const form = new URLSearchParams(String(init.body));
    const key = form.get('KEY')!;
    const option = form.get('OPTION') ?? '';
    calls.push({ key, option });
    if (o.down) return new Response('down', { status: 503 });
    if (o.refuse || !books[key]) return new Response('RESULT=AUTH&REASON=invalid api key');
    const opts = new Map(option.split(',').map((p) => p.split(':') as [string, string]));
    const max = Number(opts.get('MAX') ?? 250);
    const after = Number(opts.get('AFTERLOGID') ?? 0);
    if (opts.get('TYPE') === 'LOGIDS') {
      const ids = o.ids ?? books[key]!.map((_, i) => i + 1);
      return new Response(`RESULT=OK&COUNT=${ids.length}&LOGIDS=${ids.join(',')}`);
    }
    let rows = books[key]!.map((line, i) => ({ id: i + 1, line })).filter((r) => r.id >= after);
    if (opts.has('MODSINCE')) rows = rows.filter((r) => (o.changed ?? []).includes(r.id));
    rows = rows.slice(0, max);
    if (!rows.length) return new Response('RESULT=FAIL&REASON=no log entries found&COUNT=0');
    const adif = rows.map((r) => `<APP_QRZLOG_LOGID:${String(r.id).length}>${r.id} ${r.line}`).join('\n');
    return new Response(`RESULT=OK&COUNT=${rows.length}&ADIF=${adif.replace(/</g, '&lt;').replace(/>/g, '&gt;')}`);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

let c: Client;
let pid: number;

/** A key kept on the site for G4OED (or another callsign). */
async function siteLink(
  o: { id?: number; key?: string; due?: number | null; check?: number | null; lastLogid?: number; lastPullAt?: number | null; failures?: number } = {},
) {
  const id = o.id ?? 1;
  const key = o.key ?? `KEY-${id}-ABCDEFGH`;
  await db()
    .prepare(
      `INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, last_logid, last_pull_at, failures, next_due_at, check_due_at, created_at)
       VALUES (?1, ?2, ?3, 'site', ?4, ?5, ?6, '2027-01-01', ?7, ?8, ?9, ?10, ?11, 0)`,
    )
    .bind(
      id,
      pid,
      id === 1 ? 'G4OED' : `G4OED/${id}`,
      await keyHash(E, key),
      key.slice(-4),
      await sealKey(E, id, key),
      o.lastLogid ?? 0,
      o.lastPullAt ?? null,
      o.failures ?? 0,
      o.due === undefined ? NOW - 60 : o.due,
      o.check === undefined ? NOW + 3 * DAY : o.check,
    )
    .run();
  return key;
}

const linkRow = async (id = 1) => (await db().prepare('SELECT * FROM qrz_links WHERE id = ?1').bind(id).first<Record<string, unknown>>())!;

const run = (fetch: typeof globalThis.fetch, now = NOW, deps: QrzJobDeps = {}, e: WorkerEnv = E) =>
  qrzJob({ store: createD1RefStore(db()), env: e, now, fetch, cursor: null }, { random: () => 0.5, ...deps });

/** Runs as the scheduler would: again while it asks to. */
async function settle(fetch: typeof globalThis.fetch, now = NOW) {
  for (let i = 0; i < 50; i++) if (!(await run(fetch, now + i)).again) return i + 1;
  throw new Error('never settled');
}

const credits = async () =>
  (
    await db()
      .prepare(
        'SELECT contest_id, board, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label FROM credits WHERE player_id = ?1 ORDER BY contest_id, board, key',
      )
      .bind(pid)
      .all()
  ).results;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
});

describe('when the qrz job runs', () => {
  it('is not due without the secret, with uploads stopped, with no scheme open, or with nothing due (FR-012b)', async () => {
    const key = await siteLink();
    const q = fakeQrz({ [key]: LINES.slice(0, 5) });
    expect(await qrzDue(E, NOW)).toBe(true);
    expect(await qrzDue({ ...E, QRZ_KEY_SECRET: undefined } as unknown as WorkerEnv, NOW)).toBe(false);
    expect(await qrzDue(E, NOW - 120)).toBe(false);

    await db().prepare("INSERT INTO usage_daily (day, rows_written, uploads) VALUES ('2027-12-02', 999999, 0)").run();
    expect(await qrzDue(E, NOW)).toBe(false);
    expect(await run(q.fetch)).toEqual({ outcome: 'idle', counts: {} });
    await db().prepare('DELETE FROM usage_daily').run();

    await db()
      .prepare('UPDATE contests SET uploads_close_at = ?1')
      .bind(NOW - 1)
      .run();
    expect(await qrzDue(E, NOW)).toBe(false);
    expect(await run(q.fetch)).toEqual({ outcome: 'idle', counts: {} });
    expect(q.calls).toHaveLength(0);
    expect((await linkRow()).last_pull_at).toBeNull();
  });
});

describe('the dispatcher', () => {
  it('runs the qrz job when a kept key is due and nothing earlier is, and not otherwise', async () => {
    await db().prepare('UPDATE job_state SET next_run_at = 4102444800').run();
    const ran: string[] = [];
    const jobs = new Proxy({} as JobHandlers, { get: (_t, name: string) => async () => (ran.push(name), { outcome: 'ok', counts: {} }) });
    await runRefdataJobs(E, NOW, { jobs });
    expect(ran).toEqual([]);
    await siteLink();
    await runRefdataJobs(E, NOW, { jobs });
    expect(ran).toEqual(['qrz']);
  });

  it('039 T037 (SC-006): with the runner re-scoring, a due pull runs in the next cron run; without one, scoring does', async () => {
    const runner = env.SCORING_RUNNER!.get(env.SCORING_RUNNER!.idFromName('scoring'));
    await runInDurableObject(runner, async (_o: ScoringRunner, state) => {
      await state.storage.deleteAlarm();
      await state.storage.deleteAll();
    });
    await db().prepare('UPDATE job_state SET next_run_at = 4102444800').run();
    await siteLink();
    // A long re-score queued: a country change touching every contact.
    const queue = () =>
      db()
        .prepare(
          'INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES (\'wae-2027\', \'country\', \'{"from":"a","to":"b","prefixes":["G","M","D"],"exact":[]}\', ?1)',
        )
        .bind(NOW)
        .run();
    await queue();
    const ran: string[] = [];
    const jobs = new Proxy({} as JobHandlers, { get: (_t, name: string) => async () => (ran.push(name), { outcome: 'ok', counts: {} }) });

    const kicked = await runRefdataJobs(E, NOW, { jobs });
    expect(kicked).toMatchObject({ job: 'qrz', runner: 'kicked' });
    expect(ran).toEqual(['qrz']);
    // Let the runner finish what it was woken for.
    await vi.waitFor(async () => expect((await runInDurableObject(runner, (o: ScoringRunner) => o.status())).alarm).toBeNull(), { timeout: 30_000 });

    ran.length = 0;
    await queue();
    const { SCORING_RUNNER: _r, ...cronOnly } = E;
    void _r;
    expect(await runRefdataJobs(cronOnly as WorkerEnv, NOW, { jobs })).toMatchObject({ job: 'scoring', runner: 'absent' });
    expect(ran).toEqual(['scoring']);
  });
});

describe('a pull', () => {
  it('first asks BETWEEN, one page per run, moves the place only after storing, and ends a day on', async () => {
    const key = await siteLink();
    const q = fakeQrz({ [key]: LINES.slice(0, QRZ_PAGE * 2 + 10) });

    const first = await run(q.fetch);
    expect(q.calls).toHaveLength(1);
    expect(q.calls[0]!.option).toBe(`MAX:${QRZ_PAGE},BETWEEN:2027-01-01+2027-12-02`);
    expect(first.again).toBe(true);
    expect(first.counts.pages).toBe(1);
    let row = await linkRow();
    expect(row.last_logid).toBe(QRZ_PAGE);
    expect(JSON.parse(row.pull_state as string)).toMatchObject({ k: 'b', n: QRZ_PAGE + 1 });
    expect(row.next_due_at).toBe(NOW - 60);

    await run(q.fetch, NOW + 300);
    expect(q.calls[1]!.option).toBe(`MAX:${QRZ_PAGE},AFTERLOGID:${QRZ_PAGE + 1},BETWEEN:2027-01-01+2027-12-02`);
    const last = await run(q.fetch, NOW + 600);
    expect(last.again).toBe(false);
    row = await linkRow();
    expect(row).toMatchObject({ pull_state: null, last_logid: QRZ_PAGE * 2 + 10, last_pull_at: NOW + 600, last_outcome: 'ok', failures: 0 });
    expect(row.last_added).toBeGreaterThan(0);
    expect(row.next_due_at).toBe(NOW + 600 + DAY);
    const audit = await db()
      .prepare("SELECT actor, target, detail_json FROM audit_log WHERE action = 'qrz.pull'")
      .all<{ actor: string; detail_json: string }>();
    expect(audit.results).toHaveLength(1);
    expect(audit.results[0]!.actor).toBe('job:qrz');
    expect(JSON.parse(audit.results[0]!.detail_json)).toMatchObject({ player: pid, link: 1, trigger: 'schedule', fetched: QRZ_PAGE * 2 + 10, outcome: 'ok' });
    // Scored by the scoring job, as an upload is once finished.
    const queued = await db().prepare("SELECT count(*) AS n FROM rescore_requests WHERE kind = 'entrant' AND done_at IS NULL").first<{ n: number }>();
    expect(queued!.n).toBeGreaterThan(0);
  });

  it('later asks AFTERLOGID from the place, then MODSINCE the day before the last pull, and stores edits', async () => {
    const key = await siteLink({ lastLogid: 3, lastPullAt: NOW - DAY });
    const q = fakeQrz({ [key]: LINES.slice(0, 5) }, { changed: [2] });
    await settle(q.fetch);
    expect(q.calls.map((x) => x.option)).toEqual([`MAX:${QRZ_PAGE},AFTERLOGID:4`, `MAX:${QRZ_PAGE},MODSINCE:2027-11-30`]);
    expect(await linkRow()).toMatchObject({ pull_state: null, last_logid: 5 });
  });

  it('takes at most 2 due links, fetches both together, and drops a reply the CPU budget left (FR-012a, FR-012c)', async () => {
    const k1 = await siteLink({ id: 1, due: NOW - 600 });
    const k2 = await siteLink({ id: 2, due: NOW - 300 });
    const k3 = await siteLink({ id: 3, due: NOW - 60 });
    const q = fakeQrz({ [k1]: LINES.slice(0, 3), [k2]: LINES.slice(3, 6), [k3]: LINES.slice(6, 9) });
    let t = 0;
    const r = await run(q.fetch, NOW, { cpu: () => (t += 100) });
    expect(q.calls.map((x) => x.key)).toEqual([k1, k2]);
    expect(r.counts).toMatchObject({ links: 1, dropped: 1 });
    expect(r.again).toBe(true);
    expect((await linkRow(1)).last_pull_at).toBe(NOW);
    expect(await linkRow(2)).toMatchObject({ last_pull_at: null, pull_state: null, next_due_at: NOW - 300 });

    await settle(q.fetch, NOW + 1);
    for (const id of [1, 2, 3]) expect((await linkRow(id)).last_outcome).toBe('ok');
  });

  it('pauses on a refusal and stops pulling (FR-014)', async () => {
    const key = await siteLink();
    const q = fakeQrz({ [key]: LINES.slice(0, 3) }, { refuse: true });
    const r = await run(q.fetch);
    expect(r.again).toBe(false);
    expect(await linkRow()).toMatchObject({ paused: 'refused', paused_at: NOW, last_outcome: 'refused' });
    expect(await qrzDue(E, NOW + DAY)).toBe(false);
  });

  it('counts failures and waits a day, then 48 hours after the third, then a week', async () => {
    expect([1, 2, 3, 4, 5].map(backOff)).toEqual([DAY, DAY, 2 * DAY, 7 * DAY, 7 * DAY]);
    await siteLink({ failures: 2 });
    const q = fakeQrz({}, { down: true });
    await run(q.fetch);
    expect(await linkRow()).toMatchObject({ failures: 3, last_outcome: 'failed', next_due_at: NOW + 2 * DAY, paused: null });
  });

  it('a pull that finds nothing is one request and no import (SC-003)', async () => {
    const key = await siteLink({ lastLogid: 5 });
    const q = fakeQrz({ [key]: LINES.slice(0, 5) });
    await run(q.fetch);
    expect(q.calls).toHaveLength(1);
    expect(await linkRow()).toMatchObject({ last_outcome: 'empty', last_added: 0, last_pull_at: NOW });
    expect((await db().prepare('SELECT count(*) AS n FROM imports').first<{ n: number }>())!.n).toBe(0);
    expect((await linkRow()).next_due_at).toBeGreaterThanOrEqual(NOW + DAY - PULL_JITTER);
  });
});

describe('the weekly check', () => {
  it('sets aside contacts whose QRZ records are gone, within the ids QRZ sent', async () => {
    const key = await siteLink({ due: NOW + DAY, check: NOW - 60 });
    // Pull five first, by hand, so the site holds log ids 1–5.
    await db()
      .prepare('UPDATE qrz_links SET next_due_at = ?2 WHERE id = ?1')
      .bind(1, NOW - 60)
      .run();
    const q = fakeQrz({ [key]: LINES.slice(0, 5) }, { ids: [1, 2, 4, 5] });
    await run(q.fetch);
    await db()
      .prepare('UPDATE qrz_links SET check_due_at = ?2 WHERE id = ?1')
      .bind(1, NOW - 30)
      .run();
    const held = await db().prepare('SELECT count(*) AS n FROM qrz_records WHERE link_id = 1').first<{ n: number }>();
    const r = await run(q.fetch, NOW + 10);
    expect(q.calls.at(-1)!.option).toBe('BETWEEN:2027-01-01+2027-12-02,TYPE:LOGIDS');
    const after = await db().prepare('SELECT logid FROM qrz_records WHERE link_id = 1').all<{ logid: number }>();
    expect(after.results.map((x) => x.logid)).not.toContain(3);
    expect(r.counts.removed).toBe(held!.n - after.results.length);
    expect((await linkRow()).check_due_at).toBe(NOW + 10 + 7 * DAY);
  });
});

describe('SC-002', () => {
  it('a kept key’s pull scores exactly as the same records uploaded', async () => {
    const lines = LINES.slice(0, 300);
    const key = await siteLink();
    await settle(fakeQrz({ [key]: lines }).fetch);
    const pulled = await credits();
    expect(pulled.length).toBeGreaterThan(0);

    await resetDb();
    await setupWae(['G4OED']);
    ({ c } = await registerAs('G4OED', { now: NOW }));
    pid = await playerId('G4OED');
    await upload(
      c,
      parseAdif(`<EOH>\n${lines.join('\n')}`).records.map((x) => recordToQsoInput(x, { extended: true })),
    );
    expect(await credits()).toEqual(pulled);
  });
});
