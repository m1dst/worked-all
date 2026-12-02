/** 005 T015: uploading a log in batches: storage, idempotence, concurrency, finish and refusals (US1). */
import { env } from 'cloudflare:test';
import { loadCompiledTable } from '@sdarc/radio-kit/dxcc';
import type { ListSnapshot } from '@worked-all/rules-engine';
import { previewRecords, type Bootstrap } from '../../web/src/upload/preview.js';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, type Client } from './client.js';
import { resetDb } from './helpers.js';
import { BATCH, expectRebuildEqual, finishAll, NOW, playerId, recordsOf, setupWae, token, upload } from './scoring-helpers.js';

const records = recordsOf(g4oed1200);
let c: Client;
let pid: number;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
});

const count = async (sql: string, ...binds: unknown[]) =>
  (await env.DB.prepare(sql)
    .bind(...binds)
    .first<{ n: number }>())!.n;

describe('storage', () => {
  it('stores only the minimal fields and refuses with codes', async () => {
    const extra = [
      { call: 'DL1XYZ', date: '20270301', time: '1200', band: '20m', mode: 'CW', station: 'M1T', operator: 'G4OED' },
      { call: 'DL2XYZ', date: '20270302', time: '1200', band: '20m', mode: 'CW', station: 'M7OED' },
      { call: 'DL3XYZ', date: '20280101', time: '1200', band: '20m', mode: 'CW' },
    ];
    await env.DB.prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, 'M7OED', 'approved', 0)").bind(pid).run();
    const { responses } = await upload(c, [...extra, ...records.slice(0, 247)]);
    const r = responses[0];
    const codes = new Set(r.rejections.map((x: { code: string }) => x.code));
    expect(codes).toEqual(new Set(['OUTSIDE_OPEN_CONTESTS', 'STATION_MISMATCH', 'INVALID_DATETIME']));
    expect(r.rejections.find((x: { index: number }) => x.index === 2)).toEqual({ index: 2, code: 'INVALID_DATETIME' });
    const op = await env.DB.prepare("SELECT station_call, station_source, operator FROM contacts WHERE worked_call = 'DL1XYZ'").first();
    expect(op).toEqual({ station_call: 'G4OED', station_source: 'operator', operator: 'G4OED' });
    expect(await env.DB.prepare("SELECT station_call FROM contacts WHERE worked_call = 'DL2XYZ'").first()).toEqual({ station_call: 'M7OED' });
    expect(r.contests).toEqual([{ id: 'wae-2027', newCredits: expect.any(Number), entered: true }]);
    expect(r.contests[0].newCredits).toBeGreaterThan(0);
  });
});

describe('idempotence', () => {
  it('a re-sent batch is already received; the same file again adds nothing', async () => {
    const first = await upload(c, records);
    expect(first.responses).toHaveLength(Math.ceil(records.length / BATCH));
    const again = await c.post('/imports', {
      importToken: first.importToken,
      batchIndex: 0,
      batchCount: first.responses.length,
      records: records.slice(0, BATCH),
    });
    expect(again.json.batch).toMatchObject({ alreadyReceived: true, accepted: 0 });
    const contacts = await count('SELECT COUNT(*) AS n FROM contacts');
    await finishAll(c, first.importId);
    const before = await env.DB.prepare('SELECT board, total FROM scores ORDER BY board').all();
    c.now = NOW + 60;
    const second = await upload(c, records);
    expect(second.responses.reduce((n, r) => n + r.batch.accepted, 0)).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM contacts')).toBe(contacts);
    const fin = await finishAll(c, second.importId);
    expect(fin[0].contest.newCredits).toBe(0);
    expect((await env.DB.prepare('SELECT board, total FROM scores ORDER BY board').all()).results).toEqual(before.results);
  });
});

describe('concurrency', () => {
  it('two imports with interleaved batches end equal to a full rebuild', async () => {
    // Three batches each, overlapping.
    const a = records.slice(0, 3 * BATCH);
    const b = records.slice(2 * BATCH, 5 * BATCH);
    const ta = token();
    const tb = token();
    const send = (t: string, recs: typeof records, i: number) =>
      c.post('/imports', { importToken: t, batchIndex: i, batchCount: Math.ceil(recs.length / BATCH), records: recs.slice(i * BATCH, (i + 1) * BATCH) });
    const results = await Promise.all([send(ta, a, 0), send(tb, b, 1), send(ta, a, 2), send(tb, b, 0), send(ta, a, 1), send(tb, b, 2)]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    for (const r of results.filter((x) => x.json.import.status === 'completed' && x.json.import.importToken)) await finishAll(c, r.json.import.id);
    await expectRebuildEqual('wae-2027', pid);
  });
});

describe('finish', () => {
  it('gives scores equal to a full rebuild; refuses before completion; is idempotent', async () => {
    const t = token();
    const part = await c.post('/imports', { importToken: t, batchIndex: 0, batchCount: 2, records: [] });
    expect((await c.post(`/imports/${part.json.import.id}/finish`, {})).json.error.code).toBe('IMPORT_NOT_COMPLETE');
    c.now = NOW + 10;
    const { importId } = await upload(c, records);
    const fin = await finishAll(c, importId);
    expect(fin).toHaveLength(1);
    expect(fin[0]).toMatchObject({ contest: { id: 'wae-2027' }, pending: [] });
    const want = await expectRebuildEqual('wae-2027', pid);
    expect(fin[0].contest.score).toEqual(want.score);
    expect(fin[0].contest.newCredits).toBe([...want.winners.values()].filter((w) => w.board === 'overall').length);
    const again = await c.post(`/imports/${importId}/finish`, { contest: 'wae-2027' });
    expect(again.json.contest).toEqual(fin[0].contest);
    const row = await env.DB.prepare('SELECT engine_version, rules_hash, versions_json FROM scores WHERE board = ?1')
      .bind('overall')
      .first<Record<string, string>>();
    expect(row!.engine_version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(JSON.parse(row!.versions_json!)).toMatchObject({ country: expect.any(String), lists: { members: expect.any(String) } });
    expect((await c.get('/me/imports')).json.imports[0]).toMatchObject({ id: importId, status: 'completed' });
    expect((await c.get(`/imports/${importId}`)).json).toMatchObject({ id: importId, batchesReceived: [...Array(Math.ceil(records.length / BATCH)).keys()] });
  });
});

describe('refusals', () => {
  const batch = () => ({ importToken: token(), batchIndex: 0, batchCount: 1, records: records.slice(0, 5) });

  it('suspended entrants, foreign origins, the hourly limit and large bodies', async () => {
    expect((await c.req('POST', '/imports', batch(), { Origin: 'https://evil.test' })).json.error.code).toBe('CSRF_REJECTED');
    const huge = JSON.stringify({ ...batch(), source: 'x', records: [{ call: 'X'.repeat(129 * 1024) }] });
    expect((await c.req('POST', '/imports', huge)).json.error.code).toBe('PAYLOAD_TOO_LARGE');
    const ws = NOW - (NOW % 3600);
    await env.DB.prepare('INSERT INTO rate_limits (bucket, window_start, count) VALUES (?1, ?2, 1000)').bind(`import-player:${pid}`, ws).run();
    expect((await c.post('/imports', batch())).json.error.code).toBe('RATE_LIMITED');
    await env.DB.prepare("UPDATE players SET status = 'suspended'").run();
    expect((await c.post('/imports', batch())).json.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});

describe('preview equals the server (SC-003)', () => {
  it("the browser preview's new credits and score after equal finish, for a first upload and a second", async () => {
    const preview = async (adifRecords: typeof records) => {
      const boot = (await c.get('/scoring/bootstrap')).json as Bootstrap;
      const b = boot.contests[0]!;
      const cty = (await c.get(`/refdata/country/${b.versions.country}`)).json;
      const lists: Record<string, ListSnapshot> = {};
      for (const v of Object.values(b.versions.lists)) {
        const [name, rev] = v.split('@');
        lists[v] = (await c.get(`/refdata/lists/${name}/${rev}`)).json;
      }
      return previewRecords(adifRecords, { callsign: 'G4OED', aliases: [], bootstrap: boot, countryTable: loadCompiledTable(cty.table), lists, now: c.now });
    };
    for (const part of [records.slice(0, 700), records]) {
      const p = await preview(part);
      const { importId } = await upload(c, p.toSend);
      const [fin] = await finishAll(c, importId);
      expect(fin.contest.newCredits).toBe(p.contests[0]!.newCredits);
      expect(fin.contest.score).toEqual(p.contests[0]!.scoreAfter);
      c.now += 60;
    }
  });
});
