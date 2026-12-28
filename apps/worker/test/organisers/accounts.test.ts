/**
 * 038: the organiser's Accounts pages (contracts/http.md). Accounts for the list are seeded straight
 * into `players`, so their registration times and statuses can be set; organisers register through
 * the API so they have real sessions.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { deleteAccount, deleteAccountStmts } from '../../src/entrants/deletion.js';
import { findAccount, preconditionStmt } from '../../src/entrants/moderation.js';
import type { OrganiserMailer } from '../../src/env.js';
import { addOrganiser, removeOrganiser } from '../../src/organisers/role.js';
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

  it('040: finds an account under an approved alias, not a revoked one', async () => {
    const a = await organiser('M0AAA');
    const id = await seed('G4ABC');
    await alias(id, 'M9ABC');
    await alias(id, 'M7ABC', 'revoked');
    const r = await a.get('/organiser/accounts/m9abc');
    expect(r.status).toBe(200);
    expect(r.json.account.callsign).toBe('G4ABC');
    expect((await a.get('/organiser/accounts/M7ABC')).status).toBe(404);
    expect(await findAccount(db(), 'm9abc')).toEqual({ id, callsign: 'G4ABC', status: 'active' });
    await expect(findAccount(db(), 'M7ABC')).rejects.toThrow(/No account/);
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

/** A fake mail binding (as organisers.test.ts): records every send. */
function mailer() {
  const sent: { to: string; subject: string; text: string }[] = [];
  const m: OrganiserMailer = {
    async send(msg) {
      sent.push(msg);
      return {};
    },
  };
  return { sent, env: { EMAIL: m, ORGANISER_EMAIL_FROM: 'organisers@club.example' } };
}

const auditRows = async (action: string, target: string) =>
  (await db().prepare('SELECT actor, target, reason FROM audit_log WHERE action = ?1 AND target = ?2 ORDER BY id').bind(action, target).all()).results;
const noticeRows = async (kind: string) =>
  (await db().prepare('SELECT text FROM organiser_notices WHERE kind = ?1 ORDER BY id').bind(kind).all<{ text: string }>()).results;

describe('POST /organiser/accounts/:callsign/delete (US4)', () => {
  it('deletes with the typed callsign and a reason: audited, noticed, emailed, callsign kept', async () => {
    const mail = mailer();
    const a = await organiser('M0AAA', { env: mail.env });
    await a.post('/organiser/me/email', { email: 'a@club.example' });
    const { id } = await member();

    expect((await a.post('/organiser/accounts/G4ABC/delete', { reason: 'asked by email' })).json.error).toMatchObject({ details: { field: 'confirm' } });
    expect((await a.post('/organiser/accounts/G4ABC/delete', { confirm: 'G4ABD', reason: 'x' })).json.error).toMatchObject({ details: { field: 'confirm' } });
    expect((await a.post('/organiser/accounts/G4ABC/delete', { confirm: 'g4abc' })).json.error).toMatchObject({ details: { field: 'reason' } });

    const r = await a.post('/organiser/accounts/G4ABC/delete', { confirm: 'g4abc', reason: 'asked by email' });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ callsign: 'G4ABC', status: 'deleted', rescored: ['wae-2027'] });
    expect((await db().prepare('SELECT status FROM players WHERE id = ?1').bind(id).first())!.status).toBe('deleted');
    expect(await auditRows('entrant.delete', 'G4ABC')).toEqual([{ actor: 'organiser:M0AAA', target: 'G4ABC', reason: 'asked by email' }]);
    expect(await noticeRows('entrant.delete')).toEqual([{ text: "G4ABC's account was deleted by M0AAA: asked by email" }]);
    expect(mail.sent.at(-1)).toMatchObject({
      to: 'a@club.example',
      subject: 'Worked All: an account changed',
      text: expect.stringContaining("G4ABC's account was deleted by M0AAA: asked by email"),
    });
    expect((await client().post('/auth/register', { callsign: 'G4ABC' })).json.error.code).toBe('CALLSIGN_TAKEN');

    const again = await a.post('/organiser/accounts/G4ABC/delete', { confirm: 'G4ABC', reason: 'again' });
    expect(again.status).toBe(409);
    expect(again.json.error).toMatchObject({ code: 'ORGANISER_REFUSED', details: { reason: 'already_deleted' } });
    expect(await auditRows('entrant.delete', 'G4ABC')).toHaveLength(1);
  });

  it('refuses a request from another site, and 404s an unknown callsign', async () => {
    const a = await organiser('M0AAA');
    await seed('G4ABC');
    const cross = await a.req('POST', '/organiser/accounts/G4ABC/delete', { confirm: 'G4ABC', reason: 'x' }, { Origin: 'https://evil.example' });
    expect(cross.status).toBe(403);
    expect((await db().prepare("SELECT status FROM players WHERE callsign = 'G4ABC'").first())!.status).toBe('active');
    expect((await a.post('/organiser/accounts/G4NONE/delete', { confirm: 'G4NONE', reason: 'x' })).status).toBe(404);
  });

  it('leaves the same data as deleteAccount does (SC-003)', async () => {
    const a = await organiser('M0AAA');
    await loadLists({ members: ['G4ONE', 'G4TWO'] });
    await registerContest({ ...wae2027 }, 'open');
    await registerContest({ ...wae2027, id: 'wae-2026', title: 'Worked All Europe 2026' }, 'open');
    const ids: Record<string, number> = {};
    for (const [call, alias] of [
      ['G4ONE', 'M7ONE'],
      ['G4TWO', 'M7TWO'],
    ] as const) {
      const { c } = await registerAs(call);
      for (const id of ['wae-2027', 'wae-2026']) await c.post(`/contests/${id}/entry`, {});
      await c.post('/me/aliases', { callsign: alias });
      ids[call] = (await findId(call))!;
      await db()
        .prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, ?2, 'approved', 0)")
        .bind(ids[call], `${alias}X`)
        .run();
      await db().prepare('INSERT INTO member_activity (player_id, last_upload_at, uploads) VALUES (?1, 5, 1)').bind(ids[call]).run();
      await db()
        .prepare("INSERT INTO qrz_links (player_id, callsign, storage, key_hash, first_from, created_at) VALUES (?1, ?2, 'device', ?3, '2027-01-01', 0)")
        .bind(ids[call], call, call[3]!.repeat(64))
        .run();
    }
    await db().prepare("UPDATE contests SET status = 'final' WHERE id = 'wae-2026'").run();

    expect((await a.post('/organiser/accounts/G4ONE/delete', { confirm: 'G4ONE', reason: 'r' })).status).toBe(200);
    await deleteAccount(db(), { playerId: ids.G4TWO!, callsign: 'G4TWO', actor: 'organiser:M0AAA', reason: 'r', now: T0 });

    const snap = async (call: string) => {
      const pid = ids[call]!;
      const rows = async (sql: string) => (await db().prepare(sql).bind(pid).all()).results;
      const out = {
        players: await rows('SELECT status FROM players WHERE id = ?1'),
        entries: await rows('SELECT contest_id, status, withdrawn_by FROM entries WHERE player_id = ?1 ORDER BY contest_id'),
        aliases: await rows('SELECT status FROM player_aliases WHERE player_id = ?1 ORDER BY callsign'),
        aliasRequests: await rows('SELECT status, decided_by FROM alias_requests WHERE player_id = ?1 ORDER BY id'),
        rescores: await rows(
          "SELECT contest_id, json_extract(detail_json, '$.cause') AS cause FROM rescore_requests WHERE json_extract(detail_json, '$.player') = ?1",
        ),
        counts: await rows(
          `SELECT (SELECT COUNT(*) FROM sessions WHERE player_id = ?1) AS sessions, (SELECT COUNT(*) FROM credentials WHERE player_id = ?1) AS credentials,
                  (SELECT COUNT(*) FROM member_activity WHERE player_id = ?1) AS activity, (SELECT COUNT(*) FROM qrz_links WHERE player_id = ?1) AS qrz,
                  (SELECT COUNT(*) FROM bingo_cards WHERE player_id = ?1) AS bingo, (SELECT COUNT(*) FROM avatars WHERE player_id = ?1) AS avatars,
                  (SELECT COUNT(*) FROM organisers WHERE player_id = ?1) AS organisers`,
        ),
      };
      return out;
    };
    const one = await snap('G4ONE');
    expect(one.players).toEqual([{ status: 'deleted' }]);
    expect(one.rescores).toEqual([
      { contest_id: 'wae-2027', cause: 'deletion' },
      { contest_id: '*', cause: 'deletion' },
    ]);
    expect(await snap('G4TWO')).toEqual(one);
  });
});

describe("organisers' own accounts are protected (US5)", () => {
  const del = (c: Client, call: string) => c.post(`/organiser/accounts/${call}/delete`, { confirm: call, reason: 'r' });
  const organisers = async () => (await db().prepare('SELECT COUNT(*) AS n FROM organisers').first<{ n: number }>())!.n;

  it("refuses your own account and another organiser's, until the role is removed", async () => {
    const a = await organiser('M0AAA');
    await organiser('M0BBB');
    const own = await del(a, 'M0AAA');
    expect(own.status).toBe(409);
    expect(own.json.error).toMatchObject({ details: { reason: 'self' }, message: expect.stringContaining('your account page') });
    const other = await del(a, 'M0BBB');
    expect(other.json.error).toMatchObject({ details: { reason: 'target_organiser' }, message: expect.stringContaining('Remove the organiser role first') });
    expect(await db().prepare("SELECT status FROM players WHERE callsign IN ('M0AAA', 'M0BBB')").all()).toMatchObject({
      results: [{ status: 'active' }, { status: 'active' }],
    });
    expect(await auditRows('entrant.delete', 'M0BBB')).toEqual([]);
    await removeOrganiser(db(), { callsign: 'M0BBB', actor: 'organiser:M0AAA', reason: 'stepped down', now: T0 });
    expect((await del(a, 'M0BBB')).status).toBe(200);
  });

  it('refuses an account that became an organiser after it was read (the precondition)', async () => {
    await seed('G4ABC');
    const p = await findAccount(db(), 'G4ABC');
    await addOrganiser(db(), { callsign: 'G4ABC', actor: 'organiser:cli', reason: 't', now: T0 });
    // Straight to the batch, as a request that read the account a moment earlier would be.
    const stmts = deleteAccountStmts(db(), { playerId: p.id, callsign: 'G4ABC', actor: 'organiser:M0AAA', reason: 'r', now: T0 });
    await expect(db().batch([preconditionStmt(db(), p.id, { refuseOrganiser: true, statuses: ['active', 'suspended'] }), ...stmts])).rejects.toThrow();
    expect((await db().prepare('SELECT status FROM players WHERE id = ?1').bind(p.id).first())!.status).toBe('active');
    expect(await auditRows('entrant.delete', 'G4ABC')).toEqual([]);
    expect(await organisers()).toBe(1);
  });

  it('two deletes at once: one succeeds, one is refused, one audit row, notice and email (FR-015)', async () => {
    const mail = mailer();
    const a = await organiser('M0AAA', { env: mail.env });
    const b = await organiser('M0BBB', { env: mail.env });
    await a.post('/organiser/me/email', { email: 'a@club.example' });
    await seed('G4ABC');
    const sentBefore = mail.sent.length;
    const [x, y] = await Promise.all([del(a, 'G4ABC'), del(b, 'G4ABC')]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect((x.status === 409 ? x : y).json.error.details.reason).toBe('already_deleted');
    expect(await auditRows('entrant.delete', 'G4ABC')).toHaveLength(1);
    expect(await noticeRows('entrant.delete')).toHaveLength(1);
    expect(mail.sent.length - sentBefore).toBe(1);
  });

  it('no deletes on the Accounts page leave the site without an organiser (SC-005)', async () => {
    const a = await organiser('M0AAA');
    const b = await organiser('M0BBB');
    for (const [c, target] of [
      [a, 'M0AAA'],
      [a, 'M0BBB'],
      [b, 'M0AAA'],
      [b, 'M0BBB'],
    ] as const)
      expect((await del(c, target)).status).toBe(409);
    await Promise.all([del(a, 'M0BBB'), del(b, 'M0AAA')]);
    expect(await organisers()).toBe(2);
  });
});

describe('suspend and restore (US3)', () => {
  const act = (c: Client, call: string, what: 'suspend' | 'restore', body: object = { reason: 'logs under review' }) =>
    c.post(`/organiser/accounts/${call}/${what}`, body);
  const statusOf = async (call: string) =>
    (await db().prepare('SELECT status FROM players WHERE callsign = ?1').bind(call).first<{ status: string }>())!.status;

  it('suspends: signed out everywhere, audited, noticed, emailed; restores: the old key works again', async () => {
    const mail = mailer();
    const a = await organiser('M0AAA', { env: mail.env });
    await a.post('/organiser/me/email', { email: 'a@club.example' });
    await setSetting('registration.mode', 'open');
    const { c: g, key } = await registerAs('G4ABC');
    expect((await g.get('/me')).status).toBe(200);

    expect((await act(a, 'G4ABC', 'suspend', {})).json.error).toMatchObject({ details: { field: 'reason' } });
    const s = await act(a, 'G4ABC', 'suspend');
    expect(s.status).toBe(200);
    expect(s.json).toEqual({ callsign: 'G4ABC', status: 'suspended' });
    expect(await statusOf('G4ABC')).toBe('suspended');
    expect((await g.get('/auth/me')).json.authenticated).toBe(false);
    expect(await auditRows('entrant.suspend', 'G4ABC')).toEqual([{ actor: 'organiser:M0AAA', target: 'G4ABC', reason: 'logs under review' }]);
    expect(await noticeRows('entrant.suspend')).toEqual([{ text: "G4ABC's account was suspended by M0AAA: logs under review" }]);
    expect(mail.sent.at(-1)).toMatchObject({
      subject: 'Worked All: an account changed',
      text: expect.stringContaining("G4ABC's account was suspended by M0AAA"),
    });

    const r = await act(a, 'G4ABC', 'restore', { reason: 'sorted out' });
    expect(r.json).toEqual({ callsign: 'G4ABC', status: 'active' });
    expect(await noticeRows('entrant.restore')).toEqual([{ text: "G4ABC's account was restored by M0AAA: sorted out" }]);
    const back = client();
    expect((await back.post('/auth/login', { callsign: 'G4ABC', accessKey: key })).status).toBe(200);
  });

  it('refuses what no longer applies, and changes nothing', async () => {
    const a = await organiser('M0AAA');
    await organiser('M0BBB');
    await seed('G4SUS', { status: 'suspended' });
    await seed('G4DEL', { status: 'deleted' });
    await seed('G4ACT');
    const why = async (call: string, what: 'suspend' | 'restore') => (await act(a, call, what)).json.error?.details?.reason;
    expect(await why('G4SUS', 'suspend')).toBe('not_active');
    expect(await why('G4DEL', 'suspend')).toBe('already_deleted');
    expect(await why('G4ACT', 'restore')).toBe('not_suspended');
    const deleted = await act(a, 'G4DEL', 'restore');
    expect(deleted.json.error).toMatchObject({ details: { reason: 'already_deleted' }, message: expect.stringContaining('recovery code') });
    expect(await why('M0AAA', 'suspend')).toBe('self');
    expect(await why('M0BBB', 'suspend')).toBe('target_organiser');
    expect(await statusOf('M0BBB')).toBe('active');
    expect((await db().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('entrant.suspend', 'entrant.restore')").first<{ n: number }>())!.n).toBe(
      0,
    );
    const cross = await a.req('POST', '/organiser/accounts/G4ACT/suspend', { reason: 'x' }, { Origin: 'https://evil.example' });
    expect(cross.status).toBe(403);
  });

  it('two suspends at once: one change, one audit row, one notice', async () => {
    const a = await organiser('M0AAA');
    const b = await organiser('M0BBB');
    await seed('G4ABC');
    const [x, y] = await Promise.all([act(a, 'G4ABC', 'suspend'), act(b, 'G4ABC', 'suspend')]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect((x.status === 409 ? x : y).json.error.details.reason).toBe('not_active');
    expect(await auditRows('entrant.suspend', 'G4ABC')).toHaveLength(1);
    expect(await noticeRows('entrant.suspend')).toHaveLength(1);
  });

  it('restores a suspended organiser (suspended on the command line)', async () => {
    const a = await organiser('M0AAA');
    await organiser('M0BBB');
    await db().prepare("UPDATE players SET status = 'suspended' WHERE callsign = 'M0BBB'").run();
    expect((await act(a, 'M0BBB', 'restore', { reason: 'back' })).status).toBe(200);
    expect(await statusOf('M0BBB')).toBe('active');
  });

  it('a suspended account can not redeem a recovery code', async () => {
    const a = await organiser('M0AAA');
    await registerAs('G4ABC');
    const code = (await a.post('/organiser/recovery', { callsign: 'G4ABC', reason: 'lost key' })).json.code as string;
    expect((await act(a, 'G4ABC', 'suspend')).status).toBe(200);
    const r = await client().post('/auth/recover', { callsign: 'G4ABC', recoveryCode: code });
    expect(r.status).toBeGreaterThanOrEqual(400);
  });

  for (const what of ['suspend', 'delete'] as const)
    it(`an upload in progress stops after a ${what} (R9)`, async () => {
      const a = await organiser('M0AAA');
      const { g } = await member();
      const t = `test-${what}-1`;
      const part = await g.c.post('/imports', { importToken: t, batchIndex: 0, batchCount: 2, records: [] });
      expect(part.status).toBeLessThan(300);
      const r = what === 'suspend' ? await act(a, 'G4ABC', 'suspend') : await a.post('/organiser/accounts/G4ABC/delete', { confirm: 'G4ABC', reason: 'r' });
      expect(r.status).toBe(200);
      const next = await g.c.post('/imports', { importToken: t, batchIndex: 1, batchCount: 2, records: [] });
      expect(next.status).toBe(401);
      expect((await db().prepare('SELECT status FROM imports WHERE id = ?1').bind(part.json.import.id).first())!.status).toBe('receiving');
    });
});
