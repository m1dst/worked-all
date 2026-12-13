/** 030 T012 (contracts/http.md; research R7, R8; SC-002, SC-003, SC-004): the Activity overview. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { activityOverview } from '../../src/activity/overview.js';
import { addOrganiser } from '../../src/organisers/role.js';
import { isoWeek } from '../../src/public/snapshot.js';
import { client, DAY, registerAs, registerContest, type Client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { UPLOAD_ROWS_PER_DAY } from '../../src/scoring/limits.js';
import { dayOf, nextMidnight, rowsWrittenToday } from '../../src/scoring/usage.js';
import { NOW, playerId, recordsOf, setupWae, upload, wae2027 } from '../scoring-helpers.js';

const records = recordsOf(g4oed1200);
const acqRecords = recordsOf(g4oed1200.replaceAll('<STATION_CALLSIGN:5>G4OED', '<STATION_CALLSIGN:5>M0ACQ'));
const n = async (sql: string, ...b: unknown[]) =>
  (await env.DB.prepare(sql)
    .bind(...b)
    .first<{ n: number }>())!.n;
const enter = (contest: string, callsign: string, at: number, uploaded: number | null = null) =>
  env.DB.prepare(
    "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, first_upload_at, updated_at) SELECT ?1, id, 'active', ?2, 'entrant', ?3, ?2 FROM players WHERE callsign = ?4",
  )
    .bind(contest, at, uploaded, callsign)
    .run();
let org: Client;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M0ACQ', 'M0BBB', 'M0CCC']);
  ({ c: org } = await registerAs('G4OED', { now: NOW - 20 * DAY }));
  await addOrganiser(env.DB, { callsign: 'G4OED', actor: 'organiser:cli', reason: 'test', now: NOW - 20 * DAY });
});

describe('GET /organiser/activity', () => {
  it('headline figures equal SQL over entries, players and imports', async () => {
    const { c: acq } = await registerAs('M0ACQ', { now: NOW - 12 * DAY });
    await registerAs('M0BBB', { now: NOW - DAY });
    await enter('wae-2027', 'M0BBB', NOW - DAY);
    // M0CCC registered in an earlier month and never entered.
    await registerAs('M0CCC', { now: Date.UTC(2027, 9, 1) / 1000 });
    acq.now = NOW - 10 * DAY;
    await upload(acq, acqRecords.slice(0, 20));
    org.now = NOW;
    await upload(org, records.slice(0, 30));
    org.now = NOW + 60;
    await upload(org, records.slice(30, 40));

    org.now = NOW + 120;
    const r = await org.get('/organiser/activity');
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    const h = r.json.headline;
    const t = NOW + 120;
    const taking = "FROM entries e JOIN players p ON p.id = e.player_id AND p.status = 'active' WHERE e.status = 'active' AND e.contest_id = 'wae-2027'";
    const since = (s: number) =>
      n(
        `SELECT COUNT(DISTINCT e.player_id) AS n ${taking} AND EXISTS (SELECT 1 FROM imports i WHERE i.player_id = e.player_id AND i.status = 'completed' AND i.completed_at >= ?1)`,
        s,
      );
    expect(h.takingPart).toBe(await n(`SELECT COUNT(DISTINCT e.player_id) AS n ${taking}`));
    expect(h.takingPart).toBe(3);
    expect(h.uploaded7).toBe(await since(t - 7 * DAY));
    expect(h.uploaded7).toBe(1);
    expect(h.uploaded30).toBe(await since(t - 30 * DAY));
    expect(h.uploaded30).toBe(2);
    expect(h.enteredNeverUploaded).toBe(await n(`SELECT COUNT(*) AS n ${taking} AND e.first_upload_at IS NULL`));
    expect(h.enteredNeverUploaded).toBe(1);
    expect(h.newMembersThisMonth).toBe(await n("SELECT COUNT(*) AS n FROM players WHERE status = 'active' AND created_at >= ?1", Date.UTC(2027, 11, 1) / 1000));
    expect(h.newMembersThisMonth).toBe(1);

    expect(h.thisWeek).toEqual({ week: isoWeek(t), uploads: 2, accepted: expect.any(Number) });
    expect(h.thisWeek.accepted).toBe(await n('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1', await playerId('G4OED')));
    expect(h.lastWeek).toEqual({
      week: isoWeek(t - 7 * DAY),
      uploads: 1,
      accepted: await n('SELECT COUNT(*) AS n FROM contacts WHERE player_id = ?1', await playerId('M0ACQ')),
    });

    expect(r.json.season).toEqual({ kind: 'open', schemes: [{ id: 'wae-2027', title: wae2027.title, status: 'open' }] });
    expect(r.json.quietDays).toBe(30);
  });

  it('shows only the season’s weeks, and the most recent season when none is open', async () => {
    // An upload far outside the season leaves a '*' row the chart must not show.
    await env.DB.prepare(
      "INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted, removed, hand, improved) VALUES ('*', '2020-W10', 5, 1, 9, 0, 0, 0)",
    ).run();
    org.now = NOW;
    await upload(org, records.slice(0, 10));
    const r = await org.get('/organiser/activity');
    const weeks = r.json.weeks.map((w: { week: string }) => w.week);
    expect(weeks).not.toContain('2020-W10');
    expect(weeks.at(-1)).toBe(isoWeek(NOW));
    expect(weeks[0]).toBe(isoWeek(Date.parse(wae2027.period.start) / 1000));
    expect(r.json.weeks.at(-1)).toMatchObject({ uploads: 1, uploaders: 1 });

    await env.DB.prepare("UPDATE contests SET status = 'closed' WHERE id = 'wae-2027'").run();
    await registerContest({ ...wae2027, id: 'older' }, 'closed');
    await env.DB.prepare("UPDATE contests SET ends_at = ends_at - 400 * 86400, starts_at = starts_at - 400 * 86400 WHERE id = 'older'").run();
    const recent = await org.get('/organiser/activity');
    const end = await n("SELECT ends_at AS n FROM contests WHERE id = 'wae-2027'");
    expect(recent.json.season).toEqual({
      kind: 'recent',
      endedAt: new Date(end * 1000).toISOString(),
      schemes: [{ id: 'wae-2027', title: wae2027.title, status: 'closed' }],
    });
  });

  it('is a 404 signed out and for a non-organiser', async () => {
    expect((await client({ now: NOW }).get('/organiser/activity')).status).toBe(404);
    const { c } = await registerAs('M0ACQ', { now: NOW });
    expect((await c.get('/organiser/activity')).status).toBe(404);
  });

  it('is one batch, reading fewer than 5,000 rows for 300 members', async () => {
    const stmts: D1PreparedStatement[] = [];
    for (let i = 0; i < 300; i++) {
      const id = 1000 + i;
      stmts.push(
        env.DB.prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (?1, ?2, 'active', ?3, ?3)").bind(
          id,
          `M${i}TST`,
          NOW - 90 * DAY,
        ),
        env.DB.prepare(
          "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, first_upload_at, updated_at) VALUES ('wae-2027', ?1, 'active', ?2, 'entrant', ?3, ?2)",
        ).bind(id, NOW - 80 * DAY, i % 3 ? NOW - 70 * DAY : null),
        env.DB.prepare('INSERT INTO member_activity (player_id, last_upload_at, uploads, last_source, hand) VALUES (?1, ?2, 3, NULL, 0)').bind(
          id,
          NOW - (i % 60) * DAY,
        ),
      );
    }
    for (let w = 0; w < 52; w++)
      stmts.push(
        env.DB.prepare(
          'INSERT INTO activity_weeks (contest_id, week, uploads, uploaders, accepted, removed, hand, improved) VALUES (?1, ?2, 10, 5, 100, 0, 0, 2), (?3, ?2, 10, 5, 100, 0, 0, 0)',
        ).bind('wae-2027', isoWeek(NOW - w * 7 * DAY), '*'),
      );
    for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
    const c = countingDb(env.DB);
    const r = await activityOverview(c.db, NOW);
    expect(r.headline.takingPart).toBe(300);
    expect(c.queries()).toBe(1);
    expect(c.rowsRead()).toBeLessThan(5000);
  });
});

describe('the Free plan card', () => {
  it('gives today against the stop point, from the ledger uploads read, and the last 30 days', async () => {
    const put = (day: number, rows: number) =>
      env.DB.prepare('INSERT INTO usage_daily (day, rows_written, uploads) VALUES (?1, ?2, 0)')
        .bind(dayOf(NOW - day * DAY), rows)
        .run();
    org.now = NOW;
    await put(0, 18_400);
    await put(3, UPLOAD_ROWS_PER_DAY + 5);
    await put(31, 99_999);
    const r = await org.get('/organiser/activity');
    expect(r.json.usage.today).toEqual({ rowsWritten: 18_400, stopAt: UPLOAD_ROWS_PER_DAY, resetsAt: new Date(nextMidnight(NOW) * 1000).toISOString() });
    expect(r.json.usage.today.rowsWritten).toBe(await rowsWrittenToday(env.DB, NOW));
    const days = r.json.usage.days as { day: string; rowsWritten: number; paused: boolean }[];
    expect(days.length).toBe(30);
    expect(days[0]!.day).toBe(dayOf(NOW - 29 * DAY));
    expect(days.at(-1)).toEqual({ day: dayOf(NOW), rowsWritten: 18_400, paused: false });
    expect(days.find((d) => d.day === dayOf(NOW - 3 * DAY))).toEqual({ day: dayOf(NOW - 3 * DAY), rowsWritten: UPLOAD_ROWS_PER_DAY + 5, paused: true });
    expect(days.filter((d) => d.paused).length).toBe(1);
    expect(days.find((d) => d.day === dayOf(NOW - DAY))).toEqual({ day: dayOf(NOW - DAY), rowsWritten: 0, paused: false });
  });
});
