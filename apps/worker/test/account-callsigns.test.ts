/** 040 T010: an account is found by its primary or an approved alias; its callsigns, held and approved. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';
import { accountCallsigns, resolveAccount } from '../src/entrants/callsigns.js';

const db = () => env.DB;
const T = 1_800_000_000;

async function player(callsign: string, status = 'active'): Promise<number> {
  await db().prepare('INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)').bind(callsign, status, T).run();
  return (await db().prepare('SELECT id FROM players WHERE callsign = ?1').bind(callsign).first<{ id: number }>())!.id;
}
const alias = (playerId: number, callsign: string, status: 'approved' | 'revoked') =>
  db().prepare('INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, ?2, ?3, ?4)').bind(playerId, callsign, status, T).run();
const request = (playerId: number, callsign: string, status: string) =>
  db().prepare('INSERT INTO alias_requests (player_id, callsign, status, requested_at) VALUES (?1, ?2, ?3, ?4)').bind(playerId, callsign, status, T).run();

describe('resolveAccount', () => {
  beforeEach(() => resetDb(env.DB));

  it('finds an account by its primary, case-insensitively', async () => {
    const id = await player('2E0WHQ');
    expect(await resolveAccount(db(), ' 2e0whq ')).toEqual({ id, callsign: '2E0WHQ', status: 'active', viaAlias: false, createdAt: expect.any(Number) });
  });

  it('finds an account by an approved alias, giving the primary', async () => {
    const id = await player('2E0WHQ');
    await alias(id, 'M9WHQ', 'approved');
    expect(await resolveAccount(db(), 'M9WHQ')).toEqual({ id, callsign: '2E0WHQ', status: 'active', viaAlias: true, createdAt: expect.any(Number) });
  });

  it('does not find an account by a revoked alias, a request or an unknown callsign', async () => {
    const id = await player('2E0WHQ');
    await alias(id, 'M7WHQ', 'revoked');
    await request(id, 'M0WHQ', 'requested');
    for (const call of ['M7WHQ', 'M0WHQ', 'G4NONE']) expect(await resolveAccount(db(), call)).toBeNull();
  });

  it('reports suspended and deleted accounts with their status', async () => {
    await player('G4SUS', 'suspended');
    await player('G4DEL', 'deleted');
    expect((await resolveAccount(db(), 'G4SUS'))?.status).toBe('suspended');
    expect((await resolveAccount(db(), 'G4DEL'))?.status).toBe('deleted');
  });
});

describe('accountCallsigns', () => {
  beforeEach(() => resetDb(env.DB));

  it('lists the primary, sorted approved aliases, and every callsign held', async () => {
    const id = await player('2E0WHQ');
    await alias(id, 'M9WHQ', 'approved');
    await alias(id, 'G9WHQ', 'approved');
    await alias(id, 'M7WHQ', 'revoked');
    await request(id, 'M9WHQ', 'approved');
    await request(id, 'M3WHQ', 'rejected');
    await request(id, 'M6WHQ', 'revoked'); // its alias row was deleted on a re-approval elsewhere
    expect(await accountCallsigns(db(), id)).toEqual({
      primary: '2E0WHQ',
      approved: ['G9WHQ', 'M9WHQ'],
      held: ['2E0WHQ', 'G9WHQ', 'M3WHQ', 'M6WHQ', 'M7WHQ', 'M9WHQ'],
    });
  });

  it('is null for an unknown player', async () => {
    expect(await accountCallsigns(db(), 999)).toBeNull();
  });
});
