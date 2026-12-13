/** 029 T015, T026, T033 (contracts/http.md): a member's Year on the Air, the club's, and the home banner flag. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { memberView } from '../../src/wrapped/view.js';
import { client, setSetting } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';

const db = () => env.DB;
const FIG = (call: string) =>
  JSON.stringify({
    v: 1,
    callsign: call,
    contacts: 42,
    big: {},
    rhythm: { months: new Array(12).fill(0), top: 1 },
    personality: { id: 'all-rounder' },
    lines: {},
  });

async function player(id: number, call: string, opts: { status?: string; choice?: string } = {}) {
  await db()
    .prepare('INSERT INTO players (id, callsign, status, wrapped_choice, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, 0)')
    .bind(id, call, opts.status ?? 'active', opts.choice ?? 'public')
    .run();
}
async function edition(year: number, showing = 1) {
  await db()
    .prepare(
      "INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, showing, members, og_version) VALUES (?1, 1, 2, 'cty', 1000, ?2, 0, 3)",
    )
    .bind(year, showing)
    .run();
}
const row = (year: number, pid: number, call: string) =>
  db().prepare('INSERT INTO wrapped_members (year, player_id, figures_json) VALUES (?1, ?2, ?3)').bind(year, pid, FIG(call)).run();

describe('GET /wrapped/:year/:callsign', () => {
  beforeEach(async () => {
    await resetDb();
    await setSetting('club.name', 'Example Radio Club');
    await edition(2026);
    await player(1, 'G4WRA');
    await row(2026, 1, 'G4WRA');
  });

  it("a public member's story: figures, period, club name and avatar version, revalidated every time", async () => {
    const r = await client().get('/wrapped/2026/g4wra');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({
      status: 'ok',
      year: 2026,
      period: { from: 1, to: 2 },
      club: { name: 'Example Radio Club' },
      member: JSON.parse(FIG('G4WRA')),
      avatar: null,
    });
    expect(r.headers.get('Cache-Control')).toBe('no-cache');
    const etag = r.headers.get('ETag');
    expect(etag).toBeTruthy();
    const again = await client().req('GET', '/wrapped/2026/G4WRA', undefined, { 'If-None-Match': etag! });
    expect(again.status).toBe(304);
  });

  it('gives the avatar version when the member has an approved photo', async () => {
    await db()
      .prepare(
        "INSERT INTO avatars (id, player_id, state, type, large, small, sha256, submitted_at, approved_at) VALUES (7, 1, 'approved', 'image/png', x'00', x'00', 'h', 0, 1)",
      )
      .run();
    expect((await client().get('/wrapped/2026/G4WRA')).json.avatar).toEqual({ version: 7 });
  });

  it('a private member: only "private"', async () => {
    await db().prepare("UPDATE players SET wrapped_choice = 'private' WHERE id = 1").run();
    expect((await client().get('/wrapped/2026/G4WRA')).json).toEqual({ status: 'private', year: 2026, callsign: 'G4WRA' });
  });

  it("an approved alias redirects to the registered callsign's link; a revoked one doesn't", async () => {
    await db().batch([
      db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (1, 'M0WRA', 'approved', 0)"),
      db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (1, 'G4OLD', 'revoked', 0)"),
    ]);
    expect((await client().get('/wrapped/2026/M0WRA')).json).toEqual({ status: 'redirect', callsign: 'G4WRA' });
    expect((await client().get('/wrapped/2026/G4OLD')).json).toEqual({ status: 'none', year: 2026 });
  });

  it('every case with nothing to show gives the identical answer', async () => {
    await player(2, 'G4WRB'); // no row
    await player(3, 'G4WRC', { choice: 'none' });
    await row(2026, 3, 'G4WRC');
    await player(4, 'G4WRD', { status: 'suspended' });
    await row(2026, 4, 'G4WRD');
    await edition(2025, 0);
    await row(2025, 1, 'G4WRA');
    const none = { status: 'none', year: 2026 };
    for (const call of ['G4ZZZ', 'G4WRB', 'G4WRC', 'G4WRD']) expect((await client().get(`/wrapped/2026/${call}`)).json).toEqual(none);
    expect((await client().get('/wrapped/2025/G4WRA')).json).toEqual({ status: 'none', year: 2025 });
    expect((await client().get('/wrapped/2024/G4WRA')).json).toEqual({ status: 'none', year: 2024 });
  });

  it('refuses a malformed year or callsign', async () => {
    expect((await client().get('/wrapped/26/G4WRA')).status).toBe(400);
    expect((await client().get('/wrapped/2026/G4%3CWRA')).status).toBe(400);
  });

  it('reads with at most 2 statements and does no scoring', async () => {
    const c = countingDb(db());
    await memberView(c.db, 2026, 'G4WRA');
    expect(c.queries()).toBeLessThanOrEqual(2);
  });
});

describe('GET /wrapped/:year (the club card)', () => {
  beforeEach(async () => {
    await resetDb();
    await setSetting('club.name', 'Example Radio Club');
    await edition(2026);
  });

  it('gives the club figures, cacheable for 5 minutes, or none without a club row', async () => {
    expect((await client().get('/wrapped/2026')).json).toEqual({ status: 'none', year: 2026 });
    const fig = {
      v: 1,
      members: 3,
      contacts: 99,
      countries: 4,
      points: [],
      topMonth: 3,
      bands: [],
      modes: { cw: 0, phone: 0, digital: 0, other: 0 },
      publicMembers: [] as string[],
    };
    await db().prepare('INSERT INTO wrapped_club (year, figures_json) VALUES (2026, ?1)').bind(JSON.stringify(fig)).run();
    const r = await client().get('/wrapped/2026');
    expect(r.json).toEqual({ status: 'ok', year: 2026, period: { from: 1, to: 2 }, club: { name: 'Example Radio Club', logoUrl: null }, figures: fig });
    expect(r.headers.get('Cache-Control')).toBe('public, max-age=300');
  });

  it('links only members whose story is public now, even if they changed their mind after publish', async () => {
    await db().batch([
      db().prepare(
        "INSERT INTO players (id, callsign, status, wrapped_choice, created_at, updated_at) VALUES (1, 'G4WRA', 'active', 'public', 0, 0), (2, 'G4WRB', 'active', 'private', 0, 0), (3, 'G4WRC', 'suspended', 'public', 0, 0), (4, 'G4WRD', 'active', 'none', 0, 0)",
      ),
      db()
        .prepare('INSERT INTO wrapped_club (year, figures_json) VALUES (2026, ?1)')
        .bind(
          JSON.stringify({
            v: 1,
            members: 4,
            contacts: 9,
            countries: 1,
            points: [],
            topMonth: 1,
            bands: [],
            modes: { cw: 0, phone: 0, digital: 0, other: 0 },
            publicMembers: ['G4WRA', 'G4WRB', 'G4WRC', 'G4WRD'],
          }),
        ),
    ]);
    const c = countingDb(db());
    const { clubView } = await import('../../src/wrapped/view.js');
    const v = await clubView(c.db, 2026);
    expect(v.status === 'ok' && (v.figures as { publicMembers: string[] }).publicMembers).toEqual(['G4WRA']);
    expect(c.queries()).toBeLessThanOrEqual(2);
  });
});

describe('GET /home', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('names the newest showing edition for the banner, or null', async () => {
    expect((await client().get('/home')).json.wrapped).toBeNull();
    await edition(2025);
    await edition(2026);
    expect((await client().get('/home')).json.wrapped).toEqual({ year: 2026 });
    await db().prepare('DELETE FROM wrapped_years WHERE year = 2026').run();
    expect((await client().get('/home')).json.wrapped).toEqual({ year: 2025 });
  });
});
