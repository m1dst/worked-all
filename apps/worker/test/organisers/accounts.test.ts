/**
 * 038: the organiser's Accounts pages (contracts/http.md). Accounts for the list are seeded straight
 * into `players`, so their registration times and statuses can be set; organisers register through
 * the API so they have real sessions.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { addOrganiser } from '../../src/organisers/role.js';
import { client, DAY, registerAs, setSetting, T0, type Client } from '../client.js';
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
