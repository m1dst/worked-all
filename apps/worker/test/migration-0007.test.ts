/**
 * 011 T020: migration 0007 creates the Bingo tables with their checks; account deletion removes the
 * entrant's cards itself (the players row is kept, so no cascade would). `npm run check:migrations`
 * (forward only, no destructive statement, fresh apply) runs in the gate.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { BINGO_ID, bingo2027, cardRows } from './bingo-helpers.js';
import { loadLists, registerAs, registerContest, setSetting } from './client.js';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const HEX32 = '0123456789abcdef0123456789abcdef';
const HEX64 = HEX32 + HEX32;

const seed = (over: Record<string, unknown> = {}) => {
  const r = { seed: HEX32, members: '["A","B"]', fingerprint: HEX64, ...over };
  return db()
    .prepare("INSERT INTO contest_seeds (contest_id, seed, members, fingerprint, created_at) VALUES ('c1', ?1, ?2, ?3, 0)")
    .bind(r.seed, r.members, r.fingerprint)
    .run();
};

describe('migration 0007_bingo', () => {
  beforeEach(async () => {
    await resetDb();
    await db()
      .prepare(
        "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('c1', 'C', 'open', '{}', 'b', 0, 1, 2, 0, 0)",
      )
      .run();
  });

  it('creates both tables', async () => {
    const cols = async (t: string) => (await db().prepare(`PRAGMA table_info(${t})`).all<{ name: string }>()).results.map((c) => c.name);
    expect(await cols('contest_seeds')).toEqual(['contest_id', 'seed', 'members', 'fingerprint', 'created_at']);
    expect(await cols('bingo_cards')).toEqual(['contest_id', 'player_id', 'callsign', 'targets']);
  });

  it('checks the seed (32 hex), the fingerprint (64 hex) and the members (a JSON array)', async () => {
    for (const bad of [
      { seed: HEX32.slice(1) },
      { seed: HEX32.toUpperCase() },
      { seed: 'g' + HEX32.slice(1) },
      { fingerprint: HEX64.slice(1) },
      { fingerprint: 'z' + HEX64.slice(1) },
      { members: '{"A":1}' },
      { members: 'not json' },
    ])
      await expect(seed(bad), JSON.stringify(bad)).rejects.toThrow(/CHECK/);
    await seed();
  });

  it('never lets a seed change', async () => {
    await seed();
    await expect(db().prepare("UPDATE contest_seeds SET seed = ?1 WHERE contest_id = 'c1'").bind('f'.repeat(32)).run()).rejects.toThrow(/never changes/);
  });
});

describe('account deletion and Bingo cards', () => {
  it("deletes the entrant's cards in its batch, and keeps everyone else's", async () => {
    await resetDb();
    await setSetting('registration.mode', 'open');
    await loadLists({ members: ['M1DST', 'G4OED'] });
    await registerContest(bingo2027, 'open');
    const m = await registerAs('M1DST');
    const g = await registerAs('G4OED');
    for (const x of [m, g]) expect((await x.c.post(`/contests/${BINGO_ID}/entry`, {})).status).toBe(201);
    // Cards are written on first need: the bootstrap builds every entrant's context.
    for (const x of [m, g]) expect((await x.c.get('/scoring/bootstrap')).status).toBe(200);
    expect((await cardRows()).map((r) => r.callsign)).toEqual(['M1DST', 'G4OED']);
    expect((await m.c.post('/me/delete', { confirmCallsign: 'M1DST' })).status).toBe(200);
    expect((await cardRows()).map((r) => r.callsign)).toEqual(['G4OED']);
    expect(await db().prepare("SELECT status FROM players WHERE callsign = 'M1DST'").first()).toEqual({ status: 'deleted' });
  });
});
