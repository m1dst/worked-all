/** 030 T004 (research R2–R4, data-model "The fold"): every finished upload is folded into the activity summaries once. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { DAY, registerAs, registerContest, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { isoWeek } from '../../src/public/snapshot.js';
import { NOW, playerId, recordsOf, setupWae, upload, wae2027 } from '../scoring-helpers.js';

const records = recordsOf(g4oed1200);
const SCHEMES = ['wae-2027', 'wae-copy-a', 'wae-copy-b'];
let c: Client;
let pid: number;

type Week = { contest_id: string; week: string; uploads: number; uploaders: number; accepted: number; removed: number; hand: number };
const weeks = async () =>
  (await env.DB.prepare('SELECT contest_id, week, uploads, uploaders, accepted, removed, hand FROM activity_weeks ORDER BY contest_id, week').all<Week>())
    .results;
const row = async (contest: string, week = isoWeek(NOW)) => (await weeks()).find((w) => w.contest_id === contest && w.week === week);
const member = () => env.DB.prepare('SELECT last_upload_at, uploads, last_source, hand FROM member_activity WHERE player_id = ?1').bind(pid).first();
const n = async (sql: string, ...b: unknown[]) =>
  (await env.DB.prepare(sql)
    .bind(...b)
    .first<{ n: number }>())!.n;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  for (const id of ['wae-copy-a', 'wae-copy-b']) await registerContest({ ...wae2027, id, title: `Copy ${id}` }, 'open');
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
});

describe('a merge upload', () => {
  it('counts nothing while receiving, then once in each scheme it touched and once overall', async () => {
    const recs = records.slice(0, 60);
    const first = await c.post('/imports', { importToken: 'fold-test-1', batchIndex: 0, batchCount: 2, mode: 'merge', records: recs.slice(0, 30) });
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    expect(await weeks()).toEqual([]);
    expect(await member()).toBeNull();
    await c.post('/imports', { importToken: 'fold-test-1', batchIndex: 1, batchCount: 2, mode: 'merge', records: recs.slice(30) });

    const stored = await n('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1', pid);
    expect(stored).toBeGreaterThan(0);
    for (const id of SCHEMES) expect(await row(id)).toMatchObject({ uploads: 1, uploaders: 1, accepted: stored, removed: 0, hand: 0 });
    expect(await row('*')).toMatchObject({ uploads: 1, uploaders: 1, accepted: stored, removed: 0, hand: 0 });
    expect(await member()).toEqual({ last_upload_at: NOW, uploads: 1, last_source: null, hand: 0 });
    expect(await n('SELECT COUNT(*) AS n FROM import_scheme_counts')).toBe(0);
  });

  it('a repeated batch counts nothing twice; the same file again is an upload with nothing new', async () => {
    const recs = records.slice(0, 60);
    const { importToken } = await upload(c, recs, { batchSize: 30 });
    await c.post('/imports', { importToken, batchIndex: 1, batchCount: 2, mode: 'merge', records: recs.slice(30) });
    expect(await row('wae-2027')).toMatchObject({ uploads: 1 });
    const accepted = (await row('wae-2027'))!.accepted;
    c.now = NOW + 60;
    await upload(c, recs, { batchSize: 30 });
    expect(await row('wae-2027')).toMatchObject({ uploads: 2, uploaders: 1, accepted });
    expect(await row('*')).toMatchObject({ uploads: 2, uploaders: 1, accepted });
  });

  it('a second upload in the same week adds an upload but no uploader; the next week starts afresh', async () => {
    const earlier = NOW - 7 * DAY;
    c.now = earlier;
    await upload(c, records.slice(0, 30));
    c.now = earlier + 60;
    await upload(c, records.slice(30, 60));
    expect(await row('wae-2027', isoWeek(earlier))).toMatchObject({ uploads: 2, uploaders: 1 });
    c.now = NOW;
    await upload(c, records.slice(60, 90));
    expect(await row('wae-2027')).toMatchObject({ uploads: 1, uploaders: 1 });
    expect(await row('*')).toMatchObject({ uploads: 1, uploaders: 1 });
    expect(await member()).toMatchObject({ last_upload_at: NOW, uploads: 3 });
  });
});

describe('a replace upload', () => {
  it('records the contacts it removed in each replaced scheme, never as negative contacts', async () => {
    await upload(c, records.slice(0, 60));
    c.now = NOW + 60;
    await upload(c, records.slice(0, 30), { mode: 'replace', replaceContests: ['wae-2027'] });
    const removed = await n("SELECT COUNT(*) AS n FROM contact_exclusions WHERE contest_id = 'wae-2027'");
    expect(removed).toBeGreaterThan(0);
    expect(await row('wae-2027')).toMatchObject({ uploads: 2, removed });
    expect((await row('wae-2027'))!.accepted).toBeGreaterThanOrEqual(0);
    expect(await row('wae-copy-a')).toMatchObject({ removed: 0 });
  });
});

describe('a contact entered by hand', () => {
  it('counts in hand, not in uploads, and leaves the last upload alone', async () => {
    const r = await c.post('/contacts', { record: records[100] });
    expect(r.status).toBe(201);
    expect(await row('wae-2027')).toMatchObject({ uploads: 0, uploaders: 0, accepted: 0, hand: 1 });
    expect(await row('*')).toMatchObject({ uploads: 0, uploaders: 0, accepted: 0, hand: 1 });
    expect(await member()).toEqual({ last_upload_at: null, uploads: 0, last_source: null, hand: 1 });
  });
});
