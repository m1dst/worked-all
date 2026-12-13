/**
 * 032 T020 (research R3, FR-006): one page of QRZ records, decoded, parsed and stored, cold and
 * warm, with 5,000 members loaded and the same three contests as the 005 scoring bench. CPU = wall
 * time less time waiting for D1, as there. If the cold case is over 8 ms the job's page drops to 100.
 */
import { env } from 'cloudflare:test';
import { decodeReply } from '@sdarc/radio-kit/qrz';
import { describe, expect, it } from 'vitest';
import was2023 from '../../../contests/presets/was-2023.json';
import wam2022 from '../../../contests/presets/wam-2022.json';
import g4oed1200 from '../test/fixtures/logs/g4oed-1200.adi?raw';
import { processPage, QRZ_PAGE } from '../src/qrz/pull.js';
import { clearCountryTableCache, clearListSnapshotCache } from '../src/refdata/contest-policy.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { clearContestCache } from '../src/scoring/contest-cache.js';
import { client, registerContest } from '../test/client.js';
import { countingDb } from '../test/helpers.js';
import { NOW, playerId, setupWae } from '../test/scoring-helpers.js';

const MEMBERS = 5_000;
const call = (i: number) => `M${i % 10}${String.fromCharCode(65 + (i % 26), 65 + (Math.floor(i / 26) % 26), 65 + (Math.floor(i / 676) % 26))}`;
const to2027 = <T extends { period: { start: string; end: string; uploadsCloseAt: string } }>(c: T, id: string) => ({
  ...c,
  id,
  period: { ...c.period, start: c.period.start.replace(/^\d{4}/, '2027'), end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
});
const cold = () => {
  clearContestCache();
  clearCountryTableCache();
  clearListSnapshotCache();
};
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

const LINES = g4oed1200.split(/<EOH>/i)[1]!.trim().split(/\r?\n/);

/** QRZ's reply for page `i`: `RESULT=OK&COUNT=n&ADIF=<url-encoded ADIF with log ids>`. */
function reply(i: number): string {
  const from = (i * QRZ_PAGE) % 1000;
  const adif = LINES.slice(from, from + QRZ_PAGE)
    .map((l, j) => {
      const id = String(i * QRZ_PAGE + j + 1);
      return `<APP_QRZLOG_LOGID:${id.length}>${id} ${l}`;
    })
    .join('\n');
  return `RESULT=OK&COUNT=${QRZ_PAGE}&ADIF=${encodeURIComponent(adif)}`;
}

describe('a QRZ page within the Free plan (FR-006)', () => {
  it('decode, parse and store a page, cold and warm', { timeout: 300_000 }, async ({ annotate }) => {
    await setupWae(['G4OED']);
    const stmts: D1PreparedStatement[] = [];
    for (let i = 0; i < MEMBERS; i++)
      stmts.push(
        env.DB.prepare("INSERT INTO list_periods (list, value, grp, valid_from, opened_rev, opened_by) VALUES ('members', ?1, '', 0, 1, 'bench')").bind(
          call(i),
        ),
      );
    for (let i = 0; i < stmts.length; i += 500) await env.DB.batch(stmts.slice(i, i + 500));
    await registerContest(to2027(was2023, 'was-test'), 'open');
    await registerContest(to2027(wam2022, 'wam-test'), 'open');
    expect((await client({ now: NOW }).post('/auth/register', { callsign: 'G4OED' })).status).toBe(201);
    const pid = await playerId('G4OED');
    await env.DB.prepare(
      "INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, first_from, created_at) VALUES (1, ?1, 'G4OED', 'device', ?2, '2027-01-01', 0)",
    )
      .bind(pid, 'a'.repeat(64))
      .run();
    const link = { id: 1, player_id: pid, callsign: 'G4OED' };

    let page = 0;
    // The first page also enters the member in the three contests; reported, not budgeted (as 005).
    const run = async (n: number, before: () => void) => {
      const cpu: number[] = [];
      let queries = 0;
      for (let k = 0; k < n; k++) {
        before();
        const text = reply(page);
        const counted = countingDb(env.DB);
        const t0 = performance.now();
        const decoded = decodeReply(text);
        if (decoded.kind !== 'records') throw new Error('bench reply has no records');
        const r = await processPage(counted.db, createD1RefStore(counted.db), link, decoded.adif, {
          playerCallsign: 'G4OED',
          now: NOW,
          importToken: `qrz-bench-${page}`,
        });
        cpu.push(Math.max(0, performance.now() - t0 - counted.ioMs()));
        queries = Math.max(queries, counted.queries());
        expect(r.fetched).toBe(QRZ_PAGE);
        page++;
      }
      return { ms: median(cpu), max: Math.max(...cpu), queries };
    };
    const first = await run(1, cold);
    await annotate(`[bench] (info) first QRZ page also entering 3 contests, cold: ${first.ms.toFixed(2)} ms CPU, ${first.queries} D1 queries`);
    const results = { [`QRZ page ${QRZ_PAGE}, cold`]: await run(15, cold), [`QRZ page ${QRZ_PAGE}, warm`]: await run(15, () => {}) };
    for (const [k, v] of Object.entries(results))
      await annotate(`[bench] ${k}: ${v.ms.toFixed(2)} ms CPU median (max ${v.max.toFixed(2)}), ${v.queries} D1 queries`);
    for (const [k, v] of Object.entries(results)) {
      expect(v.ms, `${k} ms`).toBeLessThanOrEqual(8);
      expect(v.queries, `${k} queries`).toBeLessThanOrEqual(24);
    }
  });
});
