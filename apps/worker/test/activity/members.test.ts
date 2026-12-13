/** 030 T020 (contracts/http.md; research R5, R6; US3): the member list, quiet days and the download. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { activityMembers, csvCell } from '../../src/activity/members.js';
import { addOrganiser } from '../../src/organisers/role.js';
import { client, DAY, registerAs, type Client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { NOW, recordsOf, setupWae, upload } from '../scoring-helpers.js';

const records = recordsOf(g4oed1200);
const logOf = (call: string) => recordsOf(g4oed1200.replaceAll('<STATION_CALLSIGN:5>G4OED', `<STATION_CALLSIGN:${call.length}>${call}`));
const sql = (q: string, ...b: unknown[]) =>
  env.DB.prepare(q)
    .bind(...b)
    .run();
const enter = (callsign: string, at: number) =>
  sql(
    "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) SELECT 'wae-2027', id, 'active', ?1, 'entrant', ?1 FROM players WHERE callsign = ?2",
    at,
    callsign,
  );
const audit = async (action: string) =>
  (await env.DB.prepare('SELECT actor, action, target, reason, detail_json FROM audit_log WHERE action = ?1').bind(action).all()).results;
let org: Client;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M0ACQ', 'M0BBB', 'M0CCC', 'M0DDD', 'M7DDD', 'M0EEE']);
  ({ c: org } = await registerAs('G4OED', { now: NOW - DAY }));
  await addOrganiser(env.DB, { callsign: 'G4OED', actor: 'organiser:cli', reason: 'test', now: NOW - DAY });
  const { c: acq } = await registerAs('M0ACQ', { now: NOW - 41 * DAY });
  acq.now = NOW - 40 * DAY;
  await upload(acq, logOf('M0ACQ').slice(0, 10));
  await registerAs('M0BBB', { now: NOW - 5 * DAY });
  await enter('M0BBB', NOW - 5 * DAY);
  await registerAs('M0DDD', { now: NOW - 5 * DAY });
  await sql(
    "INSERT INTO player_aliases (player_id, callsign, status, created_at) SELECT id, 'M7DDD', 'approved', ?1 FROM players WHERE callsign = 'M0DDD'",
    NOW - 5 * DAY,
  );
  await enter('M0DDD', NOW - 4 * DAY);
  await registerAs('M0EEE', { now: NOW - 5 * DAY });
  await enter('M0EEE', NOW - 4 * DAY);
  await sql("UPDATE players SET status = 'suspended' WHERE callsign = 'M0EEE'");
  org.now = NOW;
  await upload(org, records.slice(0, 10));
});

type Member = { callsign: string; status: string; aliases: string[]; schemes: string[]; lastUploadAt: string | null; uploads: number; enteredAt?: string };
const byCall = (members: Member[]) => Object.fromEntries(members.map((m) => [m.callsign, m]));

describe('GET /organiser/activity/members', () => {
  it('gives each member a status, with aliases under the registered callsign and suspended members left out', async () => {
    const r = await org.get('/organiser/activity/members');
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.json.quietDays).toBe(30);
    expect(r.json.schemes).toEqual([{ id: 'wae-2027', title: 'Worked All Europe 2027' }]);
    const m = byCall(r.json.members);
    expect(Object.keys(m).sort()).toEqual(['G4OED', 'M0ACQ', 'M0BBB', 'M0CCC', 'M0DDD']);
    // Entered automatically by an upload, so Active.
    expect(m.G4OED).toMatchObject({ status: 'active', schemes: ['wae-2027'], uploads: 1, lastUploadAt: new Date(NOW * 1000).toISOString() });
    expect(m.M0ACQ).toMatchObject({ status: 'quiet', uploads: 1, lastUploadAt: new Date((NOW - 40 * DAY) * 1000).toISOString() });
    expect(m.M0BBB).toMatchObject({ status: 'never', uploads: 0, lastUploadAt: null, enteredAt: new Date((NOW - 5 * DAY) * 1000).toISOString() });
    expect(m.M0DDD).toMatchObject({ status: 'never', aliases: ['M7DDD'] });
    // On the members list but not registered: the callsign only.
    expect(m.M0CCC).toEqual({ callsign: 'M0CCC', status: 'unregistered' });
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
    for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
    const c = countingDb(env.DB);
    const r = await activityMembers(c.db, NOW);
    expect(r.members.length).toBeGreaterThan(300);
    expect(c.queries()).toBe(1);
    expect(c.rowsRead()).toBeLessThan(5000);
  });
});

describe('POST /organiser/activity/settings', () => {
  it('checks the range and needs a reason; audits; the statuses change on the next read', async () => {
    expect((await org.post('/organiser/activity/settings', { quietDays: 6, reason: 'x' })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await org.post('/organiser/activity/settings', { quietDays: 366, reason: 'x' })).json.error.code).toBe('VALIDATION_FAILED');
    expect((await org.post('/organiser/activity/settings', { quietDays: 60 })).json.error.code).toBe('VALIDATION_FAILED');
    const other = await org.req('POST', '/organiser/activity/settings', { quietDays: 60, reason: 'x' }, { Origin: 'https://evil.example' });
    expect(other.status).toBe(403);
    const ok = await org.post('/organiser/activity/settings', { quietDays: 60, reason: 'the winter is slow' });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(ok.json).toEqual({ quietDays: 60 });
    expect(await audit('settings.activity_quiet_days')).toEqual([
      { actor: 'organiser:G4OED', action: 'settings.activity_quiet_days', target: '60', reason: 'the winter is slow', detail_json: null },
    ]);
    expect(byCall((await org.get('/organiser/activity/members')).json.members).M0ACQ!.status).toBe('active');
  });
});

describe('POST /organiser/activity/members.csv', () => {
  it('returns the filtered rows as CSV and audits the download', async () => {
    const r = await org.req('POST', '/organiser/activity/members.csv', { status: ['never', 'unregistered'] });
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(r.headers.get('Content-Disposition')).toBe('attachment; filename="members-2027-12-02.csv"');
    expect(String(r.json).trim().split('\r\n')).toEqual([
      'callsign,aliases,schemes,last_upload,uploads,status',
      '"M0BBB","","wae-2027","","0","Entered, never uploaded"',
      '"M0CCC","","","","","Not registered"',
      '"M0DDD","M7DDD","wae-2027","","0","Entered, never uploaded"',
    ]);
    expect(await audit('organiser.activity_download')).toEqual([
      {
        actor: 'organiser:G4OED',
        action: 'organiser.activity_download',
        target: '3 rows',
        reason: null,
        detail_json: '{"status":["never","unregistered"],"scheme":null,"rows":3}',
      },
    ]);
    const scheme = await org.req('POST', '/organiser/activity/members.csv', { scheme: 'nope' });
    expect(String(scheme.json).trim().split('\r\n')).toEqual(['callsign,aliases,schemes,last_upload,uploads,status']);
  });

  it('puts a quote before a cell that a spreadsheet would run', () => {
    expect(csvCell('=SUM(A1)')).toBe('"\'=SUM(A1)"');
    expect(csvCell('+1')).toBe('"\'+1"');
    expect(csvCell('-1')).toBe('"\'-1"');
    expect(csvCell('@x')).toBe('"\'@x"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });
});

describe('access', () => {
  it('is a 404 for anyone but an organiser on all three', async () => {
    const { c } = await registerAs('M0CCC', { now: NOW });
    for (const who of [client({ now: NOW }), c]) {
      expect((await who.get('/organiser/activity/members')).status).toBe(404);
      expect((await who.post('/organiser/activity/members.csv', {})).status).toBe(404);
      expect((await who.post('/organiser/activity/settings', { quietDays: 60, reason: 'x' })).status).toBe(404);
    }
  });
});
