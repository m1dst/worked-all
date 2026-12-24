/**
 * 040 US1 (FR-001 to FR-006, FR-016, FR-017; research R3): switching an account's primary callsign
 * to one of its approved aliases. The old primary becomes an approved alias in the same batch.
 */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addAlias, revokeAlias } from '../src/entrants/aliases.js';
import { switchPrimary } from '../src/entrants/primary.js';
import { client, DAY, registerAs, setSetting, T0 } from './client.js';
import { wae2027Entry } from './fixtures.js';
import { resetDb } from './helpers.js';

const db = () => env.DB;

beforeEach(async () => {
  await resetDb();
  await setSetting('registration.mode', 'open');
});
afterEach(() => vi.restoreAllMocks());

async function idOf(callsign: string): Promise<number> {
  return (await db().prepare('SELECT id FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number }>())!.id;
}

/** 2E0WHQ registered and entered in WAE 2027, with M9WHQ approved. */
async function entrant() {
  const r = await registerAs('2E0WHQ');
  await wae2027Entry('2E0WHQ');
  const id = await idOf('2E0WHQ');
  await addAlias(db(), { playerId: id, alias: 'M9WHQ', organiser: 'M0ORG', reason: 'second licence', now: T0 - DAY * 3 });
  return { ...r, id };
}

const entrantSwitch = (playerId: number, to: string, now = T0) =>
  switchPrimary(db(), { playerId, to, actor: `entrant:${playerId}`, reason: null, now, by: 'entrant' });

async function aliasRows(playerId: number) {
  return (
    await db()
      .prepare('SELECT callsign, status FROM player_aliases WHERE player_id = ?1 ORDER BY callsign')
      .bind(playerId)
      .all<{ callsign: string; status: string }>()
  ).results;
}

async function snapshot(playerId: number) {
  const q = async (sql: string) => (await db().prepare(sql).bind(playerId).all()).results;
  return {
    player: await q('SELECT callsign, status FROM players WHERE id = ?1'),
    aliases: await aliasRows(playerId),
    requests: await q('SELECT callsign, status FROM alias_requests WHERE player_id = ?1 ORDER BY id'),
    identity: await q('SELECT fingerprint_callsign, primary_changed_at FROM player_identity WHERE player_id = ?1'),
    audit: await q("SELECT action FROM audit_log WHERE action = 'entrant.primary' AND json_extract(detail_json, '$.player') = ?1"),
    rescores: await q("SELECT contest_id FROM rescore_requests WHERE kind = 'entrant' AND json_extract(detail_json, '$.player') = ?1"),
  };
}

const code = async (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { code?: string; status?: number }) => e.code ?? String(e.status),
  );

describe('switchPrimary', () => {
  it('makes the alias the primary and the old primary an approved alias, in one go', async () => {
    const { id } = await entrant();
    await db().prepare('DELETE FROM rescore_requests').run();
    const before = await db().prepare("SELECT scores_version FROM contest_versions WHERE contest_id = 'wae-2027'").first<{ scores_version: number }>();
    const r = await entrantSwitch(id, 'm9whq');
    expect(r).toEqual({ from: '2E0WHQ', to: 'M9WHQ', contests: 1 });

    expect(await db().prepare('SELECT callsign, updated_at FROM players WHERE id = ?1').bind(id).first()).toEqual({ callsign: 'M9WHQ', updated_at: T0 });
    expect(await aliasRows(id)).toEqual([{ callsign: '2E0WHQ', status: 'approved' }]);
    expect(
      await db().prepare("SELECT status, decided_at, decided_by, reason FROM alias_requests WHERE player_id = ?1 AND callsign = '2E0WHQ'").bind(id).first(),
    ).toEqual({ status: 'approved', decided_at: T0, decided_by: `entrant:${id}`, reason: 'Primary callsign switched to M9WHQ' });
    const audit = await db()
      .prepare("SELECT actor, target, reason, detail_json FROM audit_log WHERE action = 'entrant.primary'")
      .all<Record<string, unknown>>();
    expect(audit.results).toEqual([
      { actor: `entrant:${id}`, target: '2E0WHQ', reason: null, detail_json: JSON.stringify({ player: id, from: '2E0WHQ', to: 'M9WHQ' }) },
    ]);
    const rescores = await db().prepare('SELECT contest_id, kind, detail_json FROM rescore_requests').all();
    expect(rescores.results).toEqual([{ contest_id: 'wae-2027', kind: 'entrant', detail_json: JSON.stringify({ player: id, cause: 'alias' }) }]);
    const after = await db().prepare("SELECT scores_version FROM contest_versions WHERE contest_id = 'wae-2027'").first<{ scores_version: number }>();
    expect(after!.scores_version).toBe((before?.scores_version ?? 0) + 1);
    expect(await db().prepare('SELECT fingerprint_callsign, primary_changed_at FROM player_identity WHERE player_id = ?1').bind(id).first()).toEqual({
      fingerprint_callsign: '2E0WHQ',
      primary_changed_at: T0,
    });
  });

  it('creates the identity row from the old primary when it is missing, and never changes the fingerprint callsign', async () => {
    const { id } = await entrant();
    await db().prepare('DELETE FROM player_identity WHERE player_id = ?1').bind(id).run();
    await entrantSwitch(id, 'M9WHQ');
    await entrantSwitch(id, '2E0WHQ', T0 + DAY);
    expect(await db().prepare('SELECT fingerprint_callsign, primary_changed_at FROM player_identity WHERE player_id = ?1').bind(id).first()).toEqual({
      fingerprint_callsign: '2E0WHQ',
      primary_changed_at: T0 + DAY,
    });
  });

  it('removes a revoked alias row holding the old primary first', async () => {
    const { id } = await entrant();
    const other = await registerAs('G4XYZ');
    void other;
    const g4 = await idOf('G4XYZ');
    // Registration allows a callsign whose alias was revoked; a revoked row for 2E0WHQ can exist.
    await db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, '2E0WHQ', 'revoked', 0)").bind(g4).run();
    expect(await code(entrantSwitch(id, 'M9WHQ'))).toBe('ok');
    expect(await aliasRows(id)).toEqual([{ callsign: '2E0WHQ', status: 'approved' }]);
    expect(await aliasRows(g4)).toEqual([]);
  });

  it('refuses anything but one of the account’s approved aliases, and changes nothing', async () => {
    const { id, c } = await entrant();
    // requested, then rejected, withdrawn and revoked
    await c.post('/me/aliases', { callsign: 'M7WHQ' });
    await db().prepare("INSERT INTO alias_requests (player_id, callsign, status, requested_at) VALUES (?1, 'M6WHQ', 'rejected', 0)").bind(id).run();
    await db().prepare("INSERT INTO alias_requests (player_id, callsign, status, requested_at) VALUES (?1, 'M5WHQ', 'withdrawn', 0)").bind(id).run();
    await addAlias(db(), { playerId: id, alias: 'M3WHQ', organiser: 'M0ORG', reason: 'x', now: T0 - DAY });
    await revokeAlias(db(), { alias: 'M3WHQ', organiser: 'M0ORG', reason: 'x', now: T0 - DAY });
    await registerAs('G4XYZ');
    await addAlias(db(), { playerId: await idOf('G4XYZ'), alias: 'M0XYZ', organiser: 'M0ORG', reason: 'x', now: T0 - DAY });
    const before = await snapshot(id);
    for (const to of ['M7WHQ', 'M6WHQ', 'M5WHQ', 'M3WHQ', 'M0XYZ', 'G4XYZ', '2E0WHQ', 'G4NONE'])
      expect(await code(entrantSwitch(id, to))).toBe('NOT_AN_APPROVED_ALIAS');
    expect(await code(entrantSwitch(id, 'not a call'))).toBe('VALIDATION_FAILED');
    expect(await snapshot(id)).toEqual(before);
  });

  it('refuses a deleted account with a 404', async () => {
    const { id } = await entrant();
    await db().prepare("UPDATE players SET status = 'deleted' WHERE id = ?1").bind(id).run();
    expect(await code(entrantSwitch(id, 'M9WHQ'))).toBe('NOT_FOUND');
    expect(await code(entrantSwitch(999_999, 'M9WHQ'))).toBe('NOT_FOUND');
  });

  it('FR-017: refuses, writing nothing, when the primary changed between the check and the batch', async () => {
    const { id } = await entrant();
    const before = await snapshot(id);
    // A D1 whose batch first sees another request rename the account.
    const racing = new Proxy(db(), {
      get(target, prop, receiver) {
        if (prop === 'batch')
          return async (stmts: D1PreparedStatement[]) => {
            await target.prepare("UPDATE players SET callsign = 'G0RACE' WHERE id = ?1").bind(id).run();
            return target.batch(stmts);
          };
        const v = Reflect.get(target, prop, receiver);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
    const r = switchPrimary(racing, { playerId: id, to: 'M9WHQ', actor: `entrant:${id}`, reason: null, now: T0, by: 'entrant' });
    expect(await code(r)).toBe('PRIMARY_CHANGED');
    await db().prepare("UPDATE players SET callsign = '2E0WHQ' WHERE id = ?1").bind(id).run();
    expect(await snapshot(id)).toEqual(before);
  });

  it('FR-016: an entrant may switch once a day; an organiser is never refused for time', async () => {
    const { id } = await entrant();
    await entrantSwitch(id, 'M9WHQ');
    const tooSoon = await entrantSwitch(id, '2E0WHQ', T0 + DAY - 1).catch((e: Error & { code?: string; status?: number }) => e);
    expect(tooSoon).toMatchObject({ code: 'SWITCH_TOO_SOON', status: 429 });
    expect((tooSoon as Error).message).toContain('2027-01-11T12:00:00Z');
    expect(
      await code(switchPrimary(db(), { playerId: id, to: '2E0WHQ', actor: 'organiser:M0ORG', reason: 'asked by email', now: T0 + 60, by: 'organiser' })),
    ).toBe('ok');
    expect(await code(entrantSwitch(id, 'M9WHQ', T0 + 60 + DAY - 1))).toBe('SWITCH_TOO_SOON');
    expect(await code(entrantSwitch(id, 'M9WHQ', T0 + 60 + DAY))).toBe('ok');
  });

  it('switching back restores the state, apart from the history rows', async () => {
    const { id } = await entrant();
    const before = await snapshot(id);
    await entrantSwitch(id, 'M9WHQ');
    await entrantSwitch(id, '2E0WHQ', T0 + DAY);
    const after = await snapshot(id);
    expect(after.player).toEqual(before.player);
    expect(after.aliases).toEqual(before.aliases);
    expect(after.identity).toEqual([{ fingerprint_callsign: '2E0WHQ', primary_changed_at: T0 + DAY }]);
    expect(after.audit).toHaveLength(2);
  });
});

describe('POST /me/primary', () => {
  it('switches the signed-in entrant and returns the new principal callsigns; the session stays valid', async () => {
    const { c } = await entrant();
    const r = await c.post('/me/primary', { callsign: 'm9whq' });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ callsign: 'M9WHQ', aliases: ['2E0WHQ'] });
    const me = await c.get('/auth/me');
    expect(me.status).toBe(200);
    expect(me.json.principal).toMatchObject({ callsign: 'M9WHQ', aliases: ['2E0WHQ'] });
  });

  it('GET /me says when the entrant may switch again, and null when they may now', async () => {
    const { c } = await entrant();
    expect((await c.get('/me')).json.switchAllowedAt).toBeNull();
    await c.post('/me/primary', { callsign: 'M9WHQ' });
    expect((await c.get('/me')).json.switchAllowedAt).toBe('2027-01-11T12:00:00Z');
    c.now = T0 + DAY;
    expect((await c.get('/me')).json.switchAllowedAt).toBeNull();
  });

  it('checks the origin and the session', async () => {
    const { c } = await entrant();
    const cross = await c.req('POST', '/me/primary', { callsign: 'M9WHQ' }, { Origin: 'https://evil.example' });
    expect(cross.status).toBe(403);
    expect((await client().post('/me/primary', { callsign: 'M9WHQ' })).status).toBe(401);
    expect(await db().prepare("SELECT 1 AS x FROM players WHERE callsign = '2E0WHQ'").first()).not.toBeNull();
  });

  it('maps each refusal to its status and code', async () => {
    const { c } = await entrant();
    const bad = await c.post('/me/primary', {});
    expect([bad.status, bad.json.error.code]).toEqual([400, 'VALIDATION_FAILED']);
    const notMine = await c.post('/me/primary', { callsign: 'G4NONE' });
    expect([notMine.status, notMine.json.error.code]).toEqual([409, 'NOT_AN_APPROVED_ALIAS']);
    expect((await c.post('/me/primary', { callsign: 'M9WHQ' })).status).toBe(200);
    const soon = await c.post('/me/primary', { callsign: '2E0WHQ' });
    expect([soon.status, soon.json.error.code]).toEqual([429, 'SWITCH_TOO_SOON']);
  });

  it('logs no key, token or cookie', async () => {
    const lines: string[] = [];
    for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const)
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void lines.push(a.map(String).join(' ')));
    const { c, key } = await entrant();
    await c.post('/me/primary', { callsign: 'M9WHQ' });
    const all = lines.join('\n');
    expect(all).not.toContain(key);
    expect(all).not.toMatch(/token|cookie|wa_session/i);
  });
});
