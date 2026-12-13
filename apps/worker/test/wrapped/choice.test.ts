/** 029 T026 (US4, contracts/http.md): a member chooses who sees their Year on the Air. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, registerAs, setSetting } from '../client.js';
import { resetDb } from '../helpers.js';

const db = () => env.DB;

describe('POST /me/wrapped and GET /me', () => {
  beforeEach(async () => {
    await resetDb();
    await setSetting('registration.mode', 'open');
  });

  it('starts public, saves a choice, audits it, and /me reports it with the years showing', async () => {
    const { c } = await registerAs('G4WRA');
    expect((await c.get('/me')).json.wrapped).toEqual({ choice: 'public', years: [] });
    const r = await c.post('/me/wrapped', { choice: 'private' });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ choice: 'private' });
    const audit = await db()
      .prepare("SELECT actor, target, detail_json FROM audit_log WHERE action = 'me.wrapped_choice'")
      .first<{ target: string; detail_json: string }>();
    expect(audit!.target).toBe('G4WRA');
    expect(JSON.parse(audit!.detail_json)).toEqual({ from: 'public', to: 'private' });

    const pid = (await db().prepare("SELECT id FROM players WHERE callsign = 'G4WRA'").first<{ id: number }>())!.id;
    await db().batch([
      db().prepare(
        "INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, showing, members) VALUES (2025, 1, 2, 'c', 1, 1, 1), (2026, 1, 2, 'c', 1, 1, 1), (2027, 1, 2, 'c', 1, 0, 1)",
      ),
      db().prepare("INSERT INTO wrapped_members (year, player_id, figures_json) VALUES (2025, ?1, '{}'), (2026, ?1, '{}'), (2027, ?1, '{}')").bind(pid),
    ]);
    expect((await c.get('/me')).json.wrapped).toEqual({ choice: 'private', years: [2025, 2026] });
  });

  it('refuses any other choice', async () => {
    const { c } = await registerAs('G4WRA');
    for (const choice of ['secret', '', null, 1]) {
      const r = await c.post('/me/wrapped', { choice });
      expect(r.status).toBe(400);
      expect(r.json.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('needs a session and the same origin', async () => {
    expect((await client().post('/me/wrapped', { choice: 'none' })).status).toBe(401);
    const { c } = await registerAs('G4WRA');
    const cross = await c.req('POST', '/me/wrapped', { choice: 'none' }, { Origin: 'https://elsewhere.example' });
    expect(cross.status).toBe(403);
  });

  it("'none' hides the story at once", async () => {
    const { c } = await registerAs('G4WRA');
    const pid = (await db().prepare("SELECT id FROM players WHERE callsign = 'G4WRA'").first<{ id: number }>())!.id;
    await db().batch([
      db().prepare(
        "INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, showing, members) VALUES (2026, 1, 2, 'c', 1, 1, 1)",
      ),
      db().prepare("INSERT INTO wrapped_members (year, player_id, figures_json) VALUES (2026, ?1, '{}')").bind(pid),
    ]);
    expect((await client().get('/wrapped/2026/G4WRA')).json.status).toBe('ok');
    await c.post('/me/wrapped', { choice: 'none' });
    expect((await client().get('/wrapped/2026/G4WRA')).json).toEqual({ status: 'none', year: 2026 });
  });

  it('the member still watches their own private story; none hides it from them too', async () => {
    const { c } = await registerAs('G4WRA');
    const pid = (await db().prepare("SELECT id FROM players WHERE callsign = 'G4WRA'").first<{ id: number }>())!.id;
    await db().batch([
      db().prepare(
        "INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, showing, members) VALUES (2026, 1, 2, 'c', 1, 1, 1)",
      ),
      db().prepare(`INSERT INTO wrapped_members (year, player_id, figures_json) VALUES (2026, ?1, '{"v":1}')`).bind(pid),
    ]);
    await c.post('/me/wrapped', { choice: 'private' });
    expect((await client().get('/wrapped/2026/G4WRA')).json.status).toBe('private');
    const own = await c.get('/me/wrapped/2026');
    expect(own.json).toMatchObject({ status: 'ok', year: 2026, member: { v: 1 } });
    expect(own.headers.get('Cache-Control')).toBe('no-store');
    await c.post('/me/wrapped', { choice: 'none' });
    expect((await c.get('/me/wrapped/2026')).json).toEqual({ status: 'none', year: 2026 });
    expect((await client().get('/me/wrapped/2026')).status).toBe(401);
  });
});
