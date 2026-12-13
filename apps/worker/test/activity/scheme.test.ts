/** 030 T016 (contracts/http.md; US2): scheme rows in the overview, and one scheme's page. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { addOrganiser } from '../../src/organisers/role.js';
import { isoWeek } from '../../src/public/snapshot.js';
import { client, DAY, registerAs, registerContest, type Client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { activitySchemeView } from '../../src/activity/scheme.js';
import { finishAll, NOW, recordsOf, setupWae, upload, wae2027 } from '../scoring-helpers.js';

const records = recordsOf(g4oed1200);
const n = async (sql: string, ...b: unknown[]) =>
  (await env.DB.prepare(sql)
    .bind(...b)
    .first<{ n: number }>())!.n;
let org: Client;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M0ACQ']);
  await registerContest({ ...wae2027, id: 'wae-copy-a', title: 'Copy A' }, 'open');
  await registerContest({ ...wae2027, id: 'wae-copy-b', title: 'Copy B' }, 'open');
  ({ c: org } = await registerAs('G4OED', { now: NOW - 20 * DAY }));
  await addOrganiser(env.DB, { callsign: 'G4OED', actor: 'organiser:cli', reason: 'test', now: NOW - 20 * DAY });
});

describe('scheme rows', () => {
  it('give entrants, uploaded, never uploaded, the last 30 days and the trend, each against SQL', async () => {
    await registerAs('M0ACQ', { now: NOW - 5 * DAY });
    await env.DB.prepare(
      "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) SELECT 'wae-copy-a', id, 'active', ?1, 'entrant', ?1 FROM players WHERE callsign = 'M0ACQ'",
    )
      .bind(NOW - 5 * DAY)
      .run();
    org.now = NOW - 7 * DAY;
    await upload(org, records.slice(0, 20));
    org.now = NOW;
    await upload(org, records.slice(20, 30));

    const r = await org.get('/organiser/activity');
    expect(r.status).toBe(200);
    const rows = r.json.schemes as {
      id: string;
      entrants: number;
      uploaded: number;
      neverUploaded: number;
      uploads30: number;
      accepted30: number;
      trend: number[];
    }[];
    expect(rows.map((s) => s.id)).toEqual(['wae-2027', 'wae-copy-a', 'wae-copy-b']);
    for (const s of rows) {
      const entries = "FROM entries WHERE status = 'active' AND contest_id = ?1";
      expect(s.entrants).toBe(await n(`SELECT COUNT(*) AS n ${entries}`, s.id));
      expect(s.uploaded).toBe(await n(`SELECT COUNT(*) AS n ${entries} AND first_upload_at IS NOT NULL`, s.id));
      expect(s.neverUploaded).toBe(s.entrants - s.uploaded);
      // One upload into three schemes counts once in each.
      expect(s.uploads30).toBe(2);
      expect(s.accepted30).toBe(await n("SELECT COUNT(*) AS n FROM contacts c JOIN players p ON p.id = c.player_id WHERE p.callsign = 'G4OED'"));
      // Weekly uploads from the scheme's first week only.
      expect(s.trend.length).toBe(weeksSince(Date.parse(wae2027.period.start) / 1000, NOW));
      expect(s.trend.slice(-2)).toEqual([1, 1]);
      expect(s.trend.reduce((a, b) => a + b, 0)).toBe(2);
    }
    expect(rows.find((s) => s.id === 'wae-copy-a')).toMatchObject({ entrants: 2, uploaded: 1, neverUploaded: 1 });
    // And once overall.
    expect(r.json.headline.thisWeek.uploads).toBe(1);
    expect(r.json.headline.lastWeek.uploads).toBe(1);
  });
});

const weeksSince = (from: number, to: number) => {
  const monday = (t: number) => t - (((Math.floor(t / DAY) + 3) % 7) * DAY + (t % DAY));
  return Math.round((monday(to) - monday(from)) / (7 * DAY)) + 1;
};

describe('GET /organiser/activity/schemes/:id', () => {
  it('gives the scheme’s figures and its weeks, with members whose score went up', async () => {
    org.now = NOW;
    const { importId } = await upload(org, records.slice(0, 40));
    await finishAll(org, importId);
    const r = await org.get('/organiser/activity/schemes/wae-copy-a');
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.json).toMatchObject({ id: 'wae-copy-a', title: 'Copy A', status: 'open', entrants: 1, uploaded: 1, neverUploaded: 0, uploads30: 1 });
    const week = r.json.weeks.at(-1);
    expect(week).toEqual({
      week: isoWeek(NOW),
      uploads: 1,
      uploaders: 1,
      accepted: await n('SELECT COUNT(*) AS n FROM contacts'),
      removed: 0,
      hand: 0,
      improved: 1,
    });
    expect(r.json.weeks[0].week).toBe(isoWeek(Date.parse(wae2027.period.start) / 1000));
  });

  it('is a 404 for an unknown or draft scheme, and for anyone but an organiser', async () => {
    await registerContest({ ...wae2027, id: 'drafty' }, 'draft');
    expect((await org.get('/organiser/activity/schemes/nope')).status).toBe(404);
    expect((await org.get('/organiser/activity/schemes/drafty')).status).toBe(404);
    expect((await client({ now: NOW }).get('/organiser/activity/schemes/wae-2027')).status).toBe(404);
    const { c } = await registerAs('M0ACQ', { now: NOW });
    expect((await c.get('/organiser/activity/schemes/wae-2027')).status).toBe(404);
  });

  it('is one batch', async () => {
    const c = countingDb(env.DB);
    expect(await activitySchemeView(c.db, 'wae-2027', NOW)).not.toBeNull();
    expect(c.queries()).toBe(1);
  });
});
