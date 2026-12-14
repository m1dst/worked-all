/**
 * 032 T037 (SC-004, FR-012a): 100 keys kept on the site, each due at its own time in a day, each
 * answered with one page of 20 records. The scheduler runs every five minutes for a day and an hour.
 * The CPU budget is enforced by a clock that charges each stored page the bench's measured cost
 * (docs/FREE_TIER_BUDGET.md, 032: 7 ms cold, so a run stores one page and drops the other reply).
 * Every link is pulled, none more than an hour late, and no run makes more than 2 QRZ requests.
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { qrzJob } from '../../src/qrz/job.js';
import { keyHash, sealKey } from '../../src/qrz/keys.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { resetDb } from '../helpers.js';
import { NOW, setupWae } from '../scoring-helpers.js';

const E = env as unknown as WorkerEnv;
const db = () => env.DB;
const LINKS = 100;
const PER_PAGE = 20;
const RUN_EVERY = 300;
const PAGE_CPU_MS = 7;
const HOUR = 3_600;
const DAY = 86_400;
/** The day starts here: within WAE 2027's upload window (NOW is 2 Dec 2027, 12:00 UTC). */
const T0 = NOW - 2 * DAY;

/** Records with no station, so each is logged as its link's callsign. */
const LINES = g4oed1200
  .split(/<EOH>/i)[1]!
  .trim()
  .split(/\r?\n/)
  .map((l) => l.replace(/<STATION_CALLSIGN:\d+>\S+\s*/i, ''));
const call = (i: number) => `M${i % 10}L${String.fromCharCode(65 + (i % 26), 65 + Math.floor(i / 26))}`;
const keyOf = (i: number) => `LOAD-${String(i).padStart(4, '0')}-KEY0`;

/** A seeded spread of due times over the day. */
function dueTimes(): number[] {
  let s = 20271202;
  return Array.from({ length: LINKS }, () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return T0 + Math.floor((s / 2 ** 31) * DAY);
  });
}

describe('100 kept keys over a day (SC-004)', () => {
  const due = dueTimes();
  async function setUp() {
    await resetDb();
    await setupWae(Array.from({ length: LINKS }, (_, i) => call(i)));
    for (let i = 0; i < LINKS; i++) {
      const p = await db()
        .prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', 0, 0) RETURNING id")
        .bind(call(i))
        .first<{ id: number }>();
      const id = i + 1;
      await db()
        .prepare(
          `INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, last_logid, last_pull_at, next_due_at, check_due_at, created_at)
           VALUES (?1, ?2, ?3, 'site', ?4, 'KEY0', ?5, '2027-01-01', 1, ?6, ?7, ?8, 0)`,
        )
        .bind(id, p!.id, call(i), await keyHash(E, keyOf(i)), await sealKey(E, id, keyOf(i)), T0 - DAY, due[i], T0 + 30 * DAY)
        .run();
    }
  }

  it('pulls every link once, at most an hour late, with at most 2 QRZ requests a run', { timeout: 300_000 }, async () => {
    await setUp();
    const page = (i: number) => {
      const from = (i * 7) % (LINES.length - PER_PAGE);
      return LINES.slice(from, from + PER_PAGE)
        .map((l, j) => `<APP_QRZLOG_LOGID:${String(j + 2).length}>${j + 2} ${l}`)
        .join('\n');
    };
    let requests = 0;
    const fetch = (async (_url: string, init: RequestInit) => {
      requests++;
      const form = new URLSearchParams(String(init.body));
      const i = Number(/^LOAD-(\d{4})-/.exec(form.get('KEY')!)![1]);
      if ((form.get('OPTION') ?? '').includes('MODSINCE')) return new Response('RESULT=FAIL&REASON=no log entries found&COUNT=0');
      return new Response(`RESULT=OK&COUNT=${PER_PAGE}&ADIF=${encodeURIComponent(page(i))}`);
    }) as typeof globalThis.fetch;

    let worst = 0;
    for (let now = T0; now <= T0 + DAY + HOUR; now += RUN_EVERY) {
      // Each run's clock: 0 when it starts, then one page's cost for each reply it has stored.
      let t = 0;
      const cpu = () => {
        const v = t;
        t += PAGE_CPU_MS;
        return v;
      };
      requests = 0;
      await qrzJob({ store: createD1RefStore(db()), env: E, now, fetch, cursor: null }, { cpu, random: () => 0.5 });
      expect(requests).toBeLessThanOrEqual(2);
    }
    const pulls = (
      await db().prepare("SELECT target, min(at) AS first FROM audit_log WHERE action = 'qrz.pull' GROUP BY target").all<{ target: string; first: number }>()
    ).results;
    expect(pulls).toHaveLength(LINKS);
    for (const p of pulls) {
      const i = Array.from({ length: LINKS }, (_, k) => call(k)).indexOf(p.target);
      worst = Math.max(worst, p.first - due[i]!);
    }
    expect(worst).toBeLessThan(HOUR);
    const outcomes = await db().prepare('SELECT last_outcome, count(*) AS n FROM qrz_links GROUP BY last_outcome').all<{ last_outcome: string; n: number }>();
    expect(outcomes.results.reduce((n, r) => n + r.n, 0)).toBe(LINKS);
    // Every link's pull stored contacts (a link due early in the day is pulled again near the end and finds nothing new).
    const stored = await db()
      .prepare("SELECT count(DISTINCT target) AS n FROM audit_log WHERE action = 'qrz.pull' AND json_extract(detail_json, '$.outcome') = 'ok'")
      .first<{ n: number }>();
    expect(stored!.n).toBe(LINKS);
  });
});
