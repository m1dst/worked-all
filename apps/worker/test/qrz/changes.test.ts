/**
 * 032 T042, T045: edits and deletions on QRZ follow through (US4; research R7; FR-008b, FR-008c;
 * SC-006). The stored-key path runs the job; the device path posts what the browser would.
 */
import { env } from 'cloudflare:test';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { normalizeQso, qsoFingerprint, resolveStation, type QsoInput } from '@sdarc/radio-kit/ham';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { qrzJob } from '../../src/qrz/job.js';
import { keyHash, sealKey } from '../../src/qrz/keys.js';
import { QRZ_PAGE } from '../../src/qrz/pull.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { rescoreEntrants } from '../../src/scoring/rebuild.js';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { finishAll, NOW, playerId, setupWae, token, upload } from '../scoring-helpers.js';

const E = env as unknown as WorkerEnv;
const db = () => env.DB;
const DAY = 86_400;
const LINES = g4oed1200.split(/<EOH>/i)[1]!.trim().split(/\r?\n/);
/** Forty records; log ids 1 and 2 are the same contact (logged twice on QRZ). */
const BOOK = [LINES[0]!, ...LINES.slice(0, 39)];
const KEY = 'KEY-1-ABCDEFGH';

let c: Client;
let pid: number;

/** A QRZ logbook that can change: log id → ADIF line; `changed` is what MODSINCE returns. */
function logbook(lines: string[]) {
  const book = new Map(lines.map((l, i) => [i + 1, l]));
  const changed = new Set<number>();
  const options: string[] = [];
  const fetch = (async (_url: string, init: RequestInit): Promise<Response> => {
    const option = new URLSearchParams(String(init.body)).get('OPTION') ?? '';
    options.push(option);
    const opts = new Map(option.split(',').map((p) => p.split(':') as [string, string]));
    const ids = [...book.keys()].sort((a, b) => a - b);
    if (opts.get('TYPE') === 'LOGIDS') return new Response(`RESULT=OK&COUNT=${ids.length}&LOGIDS=${ids.join(',')}`);
    const after = Number(opts.get('AFTERLOGID') ?? 0);
    let rows = ids.filter((id) => id >= after);
    if (opts.has('MODSINCE')) rows = rows.filter((id) => changed.has(id));
    rows = rows.slice(0, Number(opts.get('MAX') ?? 250));
    if (!rows.length) return new Response('RESULT=FAIL&REASON=no log entries found&COUNT=0');
    const adif = rows.map((id) => `<APP_QRZLOG_LOGID:${String(id).length}>${id} ${book.get(id)}`).join('\n');
    return new Response(`RESULT=OK&COUNT=${rows.length}&ADIF=${adif.replace(/</g, '&lt;').replace(/>/g, '&gt;')}`);
  }) as typeof globalThis.fetch;
  const current = () => [...book.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  return { book, changed, options, fetch, current };
}

/** The record moved to another band. */
const rebanded = (line: string) => line.replace(/<BAND:\d+>(\S+)/, (_, b: string) => (b === '15m' ? '<BAND:3>17m' : '<BAND:3>15m'));
/** The record logged as a station the member doesn't hold. */
const foreign = (line: string) => line.replace(/<STATION_CALLSIGN:\d+>\S+/, '<STATION_CALLSIGN:5>G0OTH');

const inputs = (lines: string[]): QsoInput[] => parseAdif(`<EOH>\n${lines.join('\n')}`).records.map((x) => recordToQsoInput(x, { extended: true }));

async function link(storage: 'site' | 'device') {
  await db()
    .prepare(
      `INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, next_due_at, check_due_at, created_at)
       VALUES (1, ?1, 'G4OED', ?2, ?3, ?7, ?4, '2027-01-01', ?5, ?6, 0)`,
    )
    .bind(
      pid,
      storage,
      await keyHash(E, KEY),
      storage === 'site' ? await sealKey(E, 1, KEY) : null,
      storage === 'site' ? NOW - 60 : null,
      NOW + 3 * DAY,
      storage === 'site' ? 'EFGH' : null,
    )
    .run();
}

const run = (fetch: typeof globalThis.fetch, now: number) => qrzJob({ store: createD1RefStore(db()), env: E, now, fetch, cursor: null }, { random: () => 0.5 });

async function settle(fetch: typeof globalThis.fetch, now: number) {
  for (let i = 0; i < 50; i++) if (!(await run(fetch, now + i)).again) return;
  throw new Error('never settled');
}

/** The queued re-score, as the scheduled scoring run does it. */
const rescore = (now: number) => rescoreEntrants(db(), createD1RefStore(db()), 'wae-2027', [pid], now);

const standings = async () => ({
  credits: (
    await db()
      .prepare(
        'SELECT board, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label FROM credits WHERE player_id = ?1 ORDER BY board, key',
      )
      .bind(pid)
      .all()
  ).results,
  scores: (await db().prepare('SELECT board, total FROM scores WHERE player_id = ?1 ORDER BY board').bind(pid).all()).results,
});

/** Standings from a plain upload of `lines` by a fresh G4OED. */
async function uploaded(lines: string[]) {
  await fresh();
  await finishAll(c, (await upload(c, inputs(lines))).importId);
  return standings();
}

async function fresh() {
  await resetDb();
  await setupWae(['G4OED']);
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
}

const count = async (sql: string) => (await db().prepare(sql).first<{ n: number }>())!.n;

beforeEach(fresh);

describe('a kept key: changed records and the weekly check', () => {
  it('an edit to the fields of the fingerprint replaces the contact, which counts once after the re-score (US4-1, US4-2)', async () => {
    await link('site');
    const q = logbook(BOOK);
    await settle(q.fetch, NOW);
    const before = await db().prepare('SELECT fingerprint FROM qrz_records WHERE logid = 5').first<{ fingerprint: string }>();

    q.book.set(5, rebanded(q.book.get(5)!));
    q.changed.add(5);
    await db()
      .prepare('UPDATE qrz_links SET next_due_at = ?1')
      .bind(NOW + DAY - 60)
      .run();
    await settle(q.fetch, NOW + DAY);
    expect(q.options.filter((o) => o.includes('MODSINCE'))).toEqual([`MAX:${QRZ_PAGE},MODSINCE:2027-12-01`]);
    const after = await db().prepare('SELECT fingerprint FROM qrz_records WHERE logid = 5').first<{ fingerprint: string }>();
    expect(after!.fingerprint).not.toBe(before!.fingerprint);
    const out = await db().prepare('SELECT fingerprint FROM contact_exclusions WHERE player_id = ?1').bind(pid).all<{ fingerprint: string }>();
    expect(out.results.map((r) => r.fingerprint)).toEqual([before!.fingerprint]);
    expect((await db().prepare('SELECT last_changed FROM qrz_links').first<{ last_changed: number }>())!.last_changed).toBe(1);

    await rescore(NOW + DAY + 100);
    const credited = await db().prepare('SELECT count(*) AS n FROM credits WHERE fingerprint = ?1').bind(before!.fingerprint).first<{ n: number }>();
    expect(credited!.n).toBe(0);
  });

  it('a record fetched again but unchanged changes nothing (US4-3)', async () => {
    await link('site');
    const q = logbook(BOOK);
    await settle(q.fetch, NOW);
    const snap = async () => ({
      contacts: await count('SELECT count(*) AS n FROM contacts'),
      records: (await db().prepare('SELECT logid, fingerprint FROM qrz_records ORDER BY logid').all()).results,
      excluded: await count('SELECT count(*) AS n FROM contact_exclusions'),
      rescores: await count("SELECT count(*) AS n FROM rescore_requests WHERE kind = 'entrant'"),
      ...(await standings()),
    });
    const was = await snap();
    q.changed.add(4);
    await db()
      .prepare('UPDATE qrz_links SET next_due_at = ?1')
      .bind(NOW + DAY - 60)
      .run();
    await settle(q.fetch, NOW + DAY);
    expect(await snap()).toEqual(was);
    expect(await db().prepare('SELECT last_changed, last_outcome FROM qrz_links').first()).toEqual({ last_changed: 0, last_outcome: 'empty' });
  });

  it('an edit to a callsign not held sets the old contact aside, and the new one is not one of yours', async () => {
    await link('site');
    const q = logbook(BOOK);
    await settle(q.fetch, NOW);
    const before = (await db().prepare('SELECT fingerprint FROM qrz_records WHERE logid = 6').first<{ fingerprint: string }>())!.fingerprint;
    q.book.set(6, foreign(q.book.get(6)!));
    q.changed.add(6);
    await db()
      .prepare('UPDATE qrz_links SET next_due_at = ?1')
      .bind(NOW + DAY - 60)
      .run();
    await settle(q.fetch, NOW + DAY);
    expect(await count('SELECT count(*) AS n FROM qrz_records WHERE logid = 6')).toBe(0);
    const out = await db().prepare('SELECT fingerprint FROM contact_exclusions').all<{ fingerprint: string }>();
    expect(out.results.map((r) => r.fingerprint)).toEqual([before]);
  });
});

describe('SC-006', () => {
  /** Edits 5 (band) and 6 (to another station), deletes 1 (also sent by 2) and 3. */
  const change = (q: ReturnType<typeof logbook>) => {
    q.book.set(5, rebanded(q.book.get(5)!));
    q.book.set(6, foreign(q.book.get(6)!));
    q.changed.add(5).add(6);
    q.book.delete(1);
    q.book.delete(3);
  };

  it('a kept key: after an edit, a deletion, a pull and a check, standings equal an upload of the logbook as it is now', async () => {
    await link('site');
    const q = logbook(BOOK);
    await settle(q.fetch, NOW);
    change(q);
    await db()
      .prepare('UPDATE qrz_links SET next_due_at = ?1')
      .bind(NOW + DAY - 60)
      .run();
    await settle(q.fetch, NOW + DAY);
    await db()
      .prepare('UPDATE qrz_links SET check_due_at = ?1')
      .bind(NOW + DAY + 100)
      .run();
    await settle(q.fetch, NOW + DAY + 200);
    expect(q.options.at(-1)).toContain('TYPE:LOGIDS');
    await rescore(NOW + DAY + 300);
    const pulled = await standings();
    expect(pulled.credits.length).toBeGreaterThan(0);
    expect(pulled).toEqual(await uploaded(q.current()));
  });

  it('a device key: the same, through the browser’s import and records', async () => {
    await link('device');
    const q = logbook(BOOK);
    const me = { callsign: 'G4OED', aliases: [] as string[] };
    /** Sends the records as the upload page does, then tells the site which log id brought which. */
    const send = async (ids: number[], removed: number[] = []) => {
      const records = ids.map((id) => {
        const qso = inputs([q.book.get(id)!])[0]!;
        return { id, qso };
      });
      const r = await c.post('/imports', {
        importToken: token(),
        batchIndex: 0,
        batchCount: 1,
        mode: 'merge',
        source: 'qrz:G4OED',
        records: records.map((x) => x.qso),
      });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      await finishAll(c, r.json.import.id as string);
      const pairs = records.flatMap(({ id, qso }) => {
        const n = normalizeQso(qso);
        const st = n.ok ? resolveStation(n.qso, me) : null;
        return n.ok && st?.ok ? [{ logid: id, fingerprint: qsoFingerprint(n.qso, st.stationBase) }] : [];
      });
      // A pulled record that isn't one of the member's contacts any more (US4): its old contact goes.
      const gone = ids.filter((id) => !pairs.some((p) => p.logid === id));
      expect((await c.post('/me/qrz/links/1/records', { importId: r.json.import.id, pairs, removed: [...removed, ...gone] })).status).toBe(200);
    };
    await send([...q.book.keys()]);
    change(q);
    await send([5, 6]);
    // The check: what the site holds against QRZ's ids.
    const held = (await c.get('/me/qrz/links/1/logids')).json.ids as number[];
    expect((await c.post('/me/qrz/links/1/records', { pairs: [], removed: held.filter((id) => !q.book.has(id)) })).status).toBe(200);
    const sources = (await db().prepare('SELECT DISTINCT source FROM imports').all<{ source: string }>()).results;
    expect(sources.map((x) => x.source)).toEqual(['qrz:G4OED']);
    await rescore(NOW + 100);
    const pulled = await standings();
    expect(pulled).toEqual(await uploaded(q.current()));
  });
});
