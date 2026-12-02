/** 005 T042 (US4): custom values (county) and hand-entered contacts, on WAC 2015 reopened for 2027. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import wac2015 from '../../../contests/presets/wac-2015.json';
import { registerAs, registerContest, type Client } from './client.js';
import { resetDb } from './helpers.js';
import { expectRebuildEqual, finishAll, NOW, playerId, setupWae, upload } from './scoring-helpers.js';
import { enter } from '../src/entries/service.js';

const shift = (iso: string) => iso.replace('2015-', '2027-');
const wac = {
  ...wac2015,
  id: 'wac-test',
  period: {
    ...wac2015.period,
    start: shift(wac2015.period.start),
    end: shift(wac2015.period.end),
    uploadsCloseAt: '2027-12-05T00:00:00Z',
    segments: wac2015.period.segments.map((s) => ({ ...s, start: shift(s.start), end: shift(s.end), uploadsCloseAt: '2027-12-05T00:00:00Z' })),
  },
};
let c: Client;
let pid: number;
const count = async (sql: string, ...b: unknown[]) =>
  (await env.DB.prepare(sql)
    .bind(...b)
    .first<{ n: number }>())!.n;
const qso = (call: string, day: number, over: Record<string, unknown> = {}) => ({
  call,
  date: `202706${String(day).padStart(2, '0')}`,
  time: '1200',
  band: '40m',
  mode: 'SSB',
  ...over,
});

async function stepJob(id: number) {
  for (let k = 0; k < 20; k++) {
    const s = await c.post(`/scoring-jobs/${id}/step`, {});
    if (s.json.status === 'done') return s.json;
  }
  throw new Error('job did not finish');
}

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  await registerContest(wac, 'open');
  await env.DB.prepare("UPDATE contests SET status = 'closed' WHERE id = 'wae-2027'").run();
  await env.DB.prepare("UPDATE contests SET uploads_close_at = 0 WHERE id = 'wae-2027'").run();
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
  await enter(env.DB, {
    contestId: 'wac-test',
    entrant: { playerId: pid, callsign: 'G4OED' },
    actor: { kind: 'entrant', playerId: pid },
    declarations: { power: '100W' },
    now: NOW,
  });
});

describe('custom values', () => {
  it('refuses values outside the list; contacts without one are stored but do not score', async () => {
    const r = await upload(c, [
      qso('G3AAA', 1, { custom: { 'wac-test': { county: 'NARNIA' } } }),
      qso('G3BBB', 2),
      qso('G3CCC', 3, { custom: { 'wac-test': { county: 'Arran' } } }),
    ]);
    expect(r.responses[0].rejections).toEqual([{ index: 0, code: 'CUSTOM_VALUE_INVALID' }]);
    await finishAll(c, r.importId);
    expect(await count('SELECT COUNT(*) AS n FROM contacts')).toBe(2);
    expect(await count("SELECT COUNT(*) AS n FROM credits WHERE board = '100w-year'")).toBe(1);
    await expectRebuildEqual('wac-test', pid);
  });

  it('setting a value later starts a rebuild, after which the contact scores', async () => {
    const r = await upload(c, [qso('G3BBB', 2)]);
    await finishAll(c, r.importId);
    expect(await count('SELECT COUNT(*) AS n FROM credits')).toBe(0);
    const fp = (await env.DB.prepare('SELECT fingerprint FROM contacts').first<{ fingerprint: string }>())!.fingerprint;
    const bad = await c.post(`/contacts/${encodeURIComponent(fp)}/custom`, { contest: 'wac-test', values: { county: 'NARNIA' } });
    expect(bad.json.error).toMatchObject({ code: 'VALIDATION_FAILED', details: { field: 'county' } });
    const set = await c.post(`/contacts/${encodeURIComponent(fp)}/custom`, { contest: 'wac-test', values: { county: 'borders' } });
    expect(set.status).toBe(200);
    const done = await stepJob(set.json.job.id);
    expect(done.score['100w-year']).toBe(1);
    await expectRebuildEqual('wac-test', pid);
    // Changing it through an upload moves the credit (a rebuild job), never leaving the old one.
    const again = await upload(c, [qso('G3BBB', 2, { custom: { 'wac-test': { county: 'ARRAN' } } })]);
    const fin = await c.post(`/imports/${again.importId}/finish`, {});
    expect(fin.json.contest.job).toBeTruthy();
    await stepJob(fin.json.contest.job.id);
    expect((await env.DB.prepare("SELECT dims_json FROM credits WHERE board = '100w-year'").first<{ dims_json: string }>())!.dims_json).toContain('ARRAN');
    await expectRebuildEqual('wac-test', pid);
  });

  it('adds a hand-entered contact scored like an uploaded one', async () => {
    const r = await c.post('/contacts', { record: qso('G3DDD', 4), custom: { 'wac-test': { county: 'CENTRAL' } } });
    expect(r.status).toBe(201);
    expect(r.json.finished[0]).toMatchObject({ id: 'wac-test', score: { '100w-year': 1 }, newCredits: 1 });
    expect(await env.DB.prepare('SELECT hand_entered FROM contacts').first()).toEqual({ hand_entered: 1 });
    expect((await c.get('/me/imports')).json.imports[0]).toMatchObject({ source: 'hand' });
    const bad = await c.post('/contacts', { record: qso('G3DDD', 4, { band: 'nope' }) });
    expect(bad.json.error).toMatchObject({ code: 'VALIDATION_FAILED', details: { field: 'band' } });
    await expectRebuildEqual('wac-test', pid);
  });
});
