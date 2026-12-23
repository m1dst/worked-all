/**
 * 038: the organiser's Accounts pages (contracts/http.md). Accounts for the list are seeded straight
 * into `players`, so their registration times and statuses can be set; organisers register through
 * the API so they have real sessions.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { addOrganiser } from '../../src/organisers/role.js';
import wae2027 from '../../../../contests/presets/wae-2027.json';
import { client, DAY, loadLists, registerAs, registerContest, setSetting, T0, type Client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';

const db = () => env.DB;

async function organiser(callsign: string, opts: Parameters<typeof registerAs>[1] = {}): Promise<Client> {
  const { c } = await registerAs(callsign, opts);
  await addOrganiser(db(), { callsign, actor: 'organiser:cli', reason: 'test', now: T0 });
  return c;
}

/** A players row registered `daysAgo` days before T0. */
async function seed(callsign: string, opts: { daysAgo?: number; status?: 'active' | 'suspended' | 'deleted' } = {}): Promise<number> {
  const at = T0 - (opts.daysAgo ?? 100) * DAY;
  const r = await db()
    .prepare('INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?3) RETURNING id')
    .bind(callsign, opts.status ?? 'active', at)
    .first<{ id: number }>();
  return r!.id;
}

async function alias(playerId: number, callsign: string, status: 'approved' | 'revoked' = 'approved') {
  await db().prepare('INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, ?2, ?3, 0)').bind(playerId, callsign, status).run();
}

let tokens = 0;
async function session(playerId: number, lastSeen: number, opts: { revoked?: boolean } = {}) {
  await db()
    .prepare('INSERT INTO sessions (player_id, token_hash, created_at, expires_at, last_seen_at, revoked_at) VALUES (?1, ?2, ?3, ?4, ?3, ?5)')
    .bind(playerId, `hash-${++tokens}`, lastSeen, lastSeen + 30 * DAY, opts.revoked ? lastSeen : null)
    .run();
}

beforeEach(async () => {
  await resetDb();
  await setSetting('registration.mode', 'open');
});

describe('GET /organiser/accounts (US1)', () => {
  it('pages every account, newest registration first, ties by callsign', async () => {
    const a = await organiser('M0AAA');
    // 60 seeded accounts across the statuses; M0AAA registered at T0, so it is first.
    for (let i = 0; i < 60; i++)
      await seed(`G4${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}A`, {
        daysAgo: 10 + Math.floor(i / 2),
        status: i % 10 === 0 ? 'deleted' : i % 7 === 0 ? 'suspended' : 'active',
      });
    const p1 = await a.get('/organiser/accounts');
    expect(p1.status).toBe(200);
    expect(p1.headers.get('Cache-Control')).toBe('no-store');
    expect(p1.json).toMatchObject({ page: 1, pageSize: 50, total: 61 });
    expect(p1.json.accounts).toHaveLength(50);
    expect(p1.json.accounts[0]).toMatchObject({ callsign: 'M0AAA', status: 'active', organiser: true, matchedAlias: null });
    const regs = p1.json.accounts.map((x: { registeredAt: string; callsign: string }) => [x.registeredAt, x.callsign] as const);
    for (let i = 1; i < regs.length; i++) {
      const [ra, ca] = regs[i - 1]!;
      const [rb, cb] = regs[i]!;
      expect(ra > rb || (ra === rb && ca < cb)).toBe(true);
    }
    const p2 = await a.get('/organiser/accounts?page=2');
    expect(p2.json.accounts).toHaveLength(11);
    expect((await a.get('/organiser/accounts?page=3')).json.accounts).toEqual([]);
    const all = [...p1.json.accounts, ...p2.json.accounts].map((x: { callsign: string }) => x.callsign);
    expect(new Set(all).size).toBe(61);
  });

  it('searches callsigns (case ignored) and approved aliases, and counts by status within the search', async () => {
    const a = await organiser('M0AAA');
    const abc = await seed('G4ABC', { daysAgo: 5 });
    await seed('G4ABD', { daysAgo: 6, status: 'suspended' });
    await seed('G4XYZ', { daysAgo: 7, status: 'deleted' });
    await alias(abc, 'M4QQQ');
    await alias(abc, 'M4RRR', 'revoked');

    const q = await a.get('/organiser/accounts?q=g4ab');
    expect(q.json.accounts.map((x: { callsign: string }) => x.callsign)).toEqual(['G4ABC', 'G4ABD']);
    expect(q.json.counts).toEqual({ active: 1, suspended: 1, deleted: 0 });
    expect(q.json.total).toBe(2);

    const byAlias = await a.get('/organiser/accounts?q=M4QQ');
    expect(byAlias.json.accounts).toEqual([expect.objectContaining({ callsign: 'G4ABC', matchedAlias: 'M4QQQ' })]);
    expect((await a.get('/organiser/accounts?q=M4RRR')).json.accounts).toEqual([]);

    const sus = await a.get('/organiser/accounts?q=G4&status=suspended');
    expect(sus.json.accounts.map((x: { callsign: string }) => x.callsign)).toEqual(['G4ABD']);
    // counts and total respect q but not status
    expect(sus.json.counts).toEqual({ active: 1, suspended: 1, deleted: 1 });
    expect(sus.json.total).toBe(3);
  });

  it('refuses a bad search, status or page', async () => {
    const a = await organiser('M0AAA');
    for (const [qs, field] of [
      ['q=' + 'A'.repeat(21), 'q'],
      ['q=G4%25', 'q'],
      ['q=G4_', 'q'],
      ['status=gone', 'status'],
      ['page=0', 'page'],
      ['page=x', 'page'],
    ] as const) {
      const r = await a.get(`/organiser/accounts?${qs}`);
      expect(r.status, qs).toBe(400);
      expect(r.json.error).toMatchObject({ code: 'VALIDATION_FAILED', details: { field } });
    }
    expect((await a.get('/organiser/accounts?q=' + 'A'.repeat(20))).status).toBe(200);
    expect((await a.get('/organiser/accounts?q=G4ABC/P')).status).toBe(200);
  });

  it('last seen is the latest session, ended ones included, and null with none', async () => {
    const a = await organiser('M0AAA');
    const abc = await seed('G4ABC', { daysAgo: 5 });
    await seed('G4XYZ', { daysAgo: 6 });
    await session(abc, T0 - 3 * DAY);
    await session(abc, T0 - DAY, { revoked: true });
    const r = await a.get('/organiser/accounts?q=G4');
    const by = Object.fromEntries(r.json.accounts.map((x: { callsign: string; lastSeenAt: string | null }) => [x.callsign, x.lastSeenAt]));
    expect(by.G4ABC).toBe(isoUtc(T0 - DAY));
    expect(by.G4XYZ).toBeNull();
  });

  it('is not there for anyone but an organiser', async () => {
    expect((await client().get('/organiser/accounts')).status).toBe(404);
    const { c } = await registerAs('G4ABC');
    expect((await c.get('/organiser/accounts')).status).toBe(404);
  });

  it('stays within a few queries', async () => {
    const counted = countingDb(env.DB);
    const a = await organiser('M0AAA', { env: { DB: counted.db } });
    for (let i = 0; i < 20; i++) await seed(`G4A${String.fromCharCode(65 + i)}A`);
    counted.reset();
    expect((await a.get('/organiser/accounts?q=G4')).status).toBe(200);
    expect(counted.queries()).toBeLessThanOrEqual(5);
  });
});

/** G4ABC with an alias request, entries in open, final and draft contests, an upload, sessions and a QRZ link. */
async function member() {
  await loadLists({ members: ['G4ABC'] });
  await registerContest({ ...wae2027 }, 'open');
  await registerContest({ ...wae2027, id: 'wae-2026', title: 'Worked All Europe 2026' }, 'open');
  await registerContest({ ...wae2027, id: 'wae-2025', title: 'Worked All Europe 2025' }, 'open');
  const g = await registerAs('G4ABC');
  for (const id of ['wae-2027', 'wae-2026', 'wae-2025']) expect((await g.c.post(`/contests/${id}/entry`, {})).status).toBeLessThan(300);
  await db().prepare("UPDATE contests SET status = 'final' WHERE id = 'wae-2026'").run();
  await db().prepare("UPDATE contests SET status = 'draft' WHERE id = 'wae-2025'").run();
  await g.c.post('/me/aliases', { callsign: 'M7ABC' });
  const id = (await findId('G4ABC'))!;
  await db()
    .prepare(
      `INSERT INTO imports (id, player_id, client_token, mode, source, status, batch_count, records_received, records_accepted, records_duplicate, records_rejected, records_removed, created_at, updated_at, completed_at)
       VALUES ('imp-1', ?1, 'tok', 'merge', 'N1MM', 'completed', 1, 412, 398, 10, 4, 0, ?2, ?2, ?2)`,
    )
    .bind(id, T0 - DAY)
    .run();
  await db()
    .prepare(
      `INSERT INTO qrz_links (player_id, callsign, storage, key_hash, key_tail, sealed_key, first_from, created_at)
       VALUES (?1, 'G4ABC', 'site', ?2, 'WXYZ', 'sealed-secret-value', '2027-01-01', 0)`,
    )
    .bind(id, 'k'.repeat(64))
    .run();
  return { g, id };
}

async function findId(callsign: string) {
  return (await db().prepare('SELECT id FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number }>())?.id;
}

describe('GET /organiser/accounts/:callsign (US2)', () => {
  it('404s an unknown callsign and finds one case-insensitively', async () => {
    const a = await organiser('M0AAA');
    expect((await a.get('/organiser/accounts/G4NONE')).status).toBe(404);
    await seed('G4ABC');
    const r = await a.get('/organiser/accounts/g4abc');
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.json.account.callsign).toBe('G4ABC');
  });

  it('shows sign-in, aliases, entries, uploads, history and what deleting would do', async () => {
    const a = await organiser('M0AAA');
    const { id } = await member();
    await db()
      .prepare("INSERT INTO audit_log (at, actor, action, target, reason) VALUES (?1, 'organiser:M0XYZ', 'entrant.suspend', 'G4ABC', 'logs under review')")
      .bind(T0 - 2 * DAY)
      .run();
    await db()
      .prepare("INSERT INTO audit_log (at, actor, action, target, reason) VALUES (?1, 'organiser:organiser', 'recovery.issue', 'G4ABC', 'lost key')")
      .bind(T0 - DAY)
      .run();
    // Not part of the history: another action, and another target.
    await db().prepare("INSERT INTO audit_log (at, actor, action, target, reason) VALUES (1, 'x', 'contest.publish', 'G4ABC', 'r')").run();
    await db().prepare("INSERT INTO audit_log (at, actor, action, target, reason) VALUES (1, 'x', 'entrant.suspend', 'G4XYZ', 'r')").run();

    const r = await a.get('/organiser/accounts/G4ABC');
    expect(r.status).toBe(200);
    const v = r.json;
    expect(v.account).toMatchObject({ callsign: 'G4ABC', status: 'active', organiser: false, you: false, liveSessions: 1 });
    expect(v.account.registeredAt).toEqual(expect.any(String));
    expect(v.account.lastSeenAt).toEqual(expect.any(String));
    expect(v.aliasRequests).toEqual([expect.objectContaining({ callsign: 'M7ABC', status: 'requested' })]);
    expect(v.entries.map((e: { contestId: string }) => e.contestId).sort()).toEqual(['wae-2025', 'wae-2026', 'wae-2027']);
    expect(v.entries[0]).toEqual(expect.objectContaining({ title: expect.any(String), status: expect.any(String), declarations: expect.any(Object) }));
    expect(v.uploads).toEqual([
      {
        at: isoUtc(T0 - DAY),
        completedAt: isoUtc(T0 - DAY),
        source: 'N1MM',
        mode: 'merge',
        status: 'completed',
        received: 412,
        accepted: 398,
        duplicate: 10,
        rejected: 4,
        removed: 0,
      },
    ]);
    expect(v.history).toEqual([
      { at: isoUtc(T0 - DAY), action: 'recovery.issue', by: 'command line', reason: 'lost key' },
      { at: isoUtc(T0 - 2 * DAY), action: 'entrant.suspend', by: 'M0XYZ', reason: 'logs under review' },
    ]);
    expect(v.deletion).toEqual({
      rescored: [{ id: 'wae-2027', title: wae2027.title, status: 'open' }],
      withdrawn: [{ id: 'wae-2025', title: 'Worked All Europe 2025' }],
      kept: [{ id: 'wae-2026', title: 'Worked All Europe 2026' }],
    });
    expect(v.actions).toEqual({ suspend: { allowed: true }, restore: { allowed: false, why: 'not_suspended' }, delete: { allowed: true } });
    expect(id).toBeGreaterThan(0);
  });

  it('a withdrawn entry is in none of the deletion lists; "member" names a self-delete', async () => {
    const a = await organiser('M0AAA');
    const { id } = await member();
    await db().prepare("UPDATE entries SET status = 'withdrawn' WHERE player_id = ?1 AND contest_id = 'wae-2027'").bind(id).run();
    await db()
      .prepare("INSERT INTO audit_log (at, actor, action, target, reason) VALUES (5, ?1, 'entrant.delete', 'G4ABC', 'Deleted by the entrant')")
      .bind(`entrant:${id}`)
      .run();
    const v = (await a.get('/organiser/accounts/G4ABC')).json;
    expect(v.deletion.rescored).toEqual([]);
    expect(v.history.at(-1)).toMatchObject({ action: 'entrant.delete', by: 'member' });
  });

  it('says which actions are allowed, and why not', async () => {
    const a = await organiser('M0AAA');
    await organiser('M0BBB');
    await seed('G4SUS', { status: 'suspended' });
    await seed('G4DEL', { status: 'deleted' });
    const actions = async (call: string) => (await a.get(`/organiser/accounts/${call}`)).json;
    const own = await actions('M0AAA');
    expect(own.account).toMatchObject({ you: true, organiser: true });
    expect(own.actions).toEqual({
      suspend: { allowed: false, why: 'self' },
      restore: { allowed: false, why: 'self' },
      delete: { allowed: false, why: 'self' },
    });
    expect((await actions('M0BBB')).actions).toEqual({
      suspend: { allowed: false, why: 'target_organiser' },
      restore: { allowed: false, why: 'not_suspended' },
      delete: { allowed: false, why: 'target_organiser' },
    });
    expect((await actions('G4SUS')).actions).toEqual({ suspend: { allowed: false, why: 'not_active' }, restore: { allowed: true }, delete: { allowed: true } });
    expect((await actions('G4DEL')).actions).toEqual({
      suspend: { allowed: false, why: 'already_deleted' },
      restore: { allowed: false, why: 'already_deleted' },
      delete: { allowed: false, why: 'already_deleted' },
    });
  });

  it('carries no key, verifier, token hash or QRZ key', async () => {
    const a = await organiser('M0AAA');
    const { id } = await member();
    const raw = JSON.stringify((await a.get('/organiser/accounts/G4ABC')).json);
    const secrets = [
      ...(await db().prepare('SELECT verifier FROM credentials WHERE player_id = ?1').bind(id).all<{ verifier: string }>()).results.map((r) => r.verifier),
      ...(await db().prepare('SELECT token_hash FROM sessions WHERE player_id = ?1').bind(id).all<{ token_hash: string }>()).results.map((r) => r.token_hash),
      'k'.repeat(64),
      'WXYZ',
      'sealed-secret-value',
      'tok',
    ];
    expect(secrets.length).toBeGreaterThan(4);
    for (const s of secrets) expect(raw.includes(s), s).toBe(false);
  });

  it('stays within a dozen queries', async () => {
    const counted = countingDb(env.DB);
    const a = await organiser('M0AAA', { env: { DB: counted.db } });
    await member();
    counted.reset();
    expect((await a.get('/organiser/accounts/G4ABC')).status).toBe(200);
    expect(counted.queries()).toBeLessThanOrEqual(12);
  });
});
