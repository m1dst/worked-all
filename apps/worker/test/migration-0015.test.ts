/** 027 T008: migration 0015 adds avatar photos and their notices (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const cols = async (t: string) => (await db().prepare(`PRAGMA table_info(${t})`).all<{ name: string }>()).results.map((c) => c.name);

const avatar = (o: { player?: number; state?: string; type?: string; large?: number; small?: number; approvedAt?: number | null }) =>
  db()
    .prepare(
      `INSERT INTO avatars (player_id, state, type, large, small, sha256, submitted_at, approved_at, approved_by)
       VALUES (?1, ?2, ?3, zeroblob(?4), zeroblob(?5), 'h', 0, ?6, ?7)`,
    )
    .bind(
      o.player ?? 1,
      o.state ?? 'waiting',
      o.type ?? 'image/webp',
      o.large ?? 100,
      o.small ?? 10,
      o.approvedAt === undefined ? null : o.approvedAt,
      o.approvedAt == null ? null : 'organiser:G0ORG',
    );

describe('migration 0015_avatars', () => {
  beforeEach(async () => {
    await resetDb();
    await db().batch([db().prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'G0TST', 0, 0), (2, 'M0ABC', 0, 0)")]);
  });

  it('creates both tables', async () => {
    expect(await cols('avatars')).toEqual(['id', 'player_id', 'state', 'type', 'large', 'small', 'sha256', 'submitted_at', 'approved_at', 'approved_by']);
    expect(await cols('avatar_notices')).toEqual(['player_id', 'kind', 'reason', 'at']);
  });

  it('checks state, type, sizes and that only an approved photo has an approval time', async () => {
    await expect(avatar({ state: 'hidden' }).run()).rejects.toThrow(/CHECK/);
    await expect(avatar({ type: 'image/svg+xml' }).run()).rejects.toThrow(/CHECK/);
    await expect(avatar({ large: 48_001 }).run()).rejects.toThrow(/CHECK/);
    await expect(avatar({ large: 0 }).run()).rejects.toThrow(/CHECK/);
    await expect(avatar({ small: 8_001 }).run()).rejects.toThrow(/CHECK/);
    await expect(avatar({ state: 'approved' }).run()).rejects.toThrow(/CHECK/);
    await expect(avatar({ state: 'waiting', approvedAt: 5 }).run()).rejects.toThrow(/CHECK/);
    await avatar({ large: 48_000, small: 8_000 }).run();
    await avatar({ state: 'approved', approvedAt: 5 }).run();
  });

  it('allows one waiting and one approved photo per player', async () => {
    await avatar({}).run();
    await expect(avatar({}).run()).rejects.toThrow(/UNIQUE/);
    await avatar({ state: 'approved', approvedAt: 1 }).run();
    await expect(avatar({ state: 'approved', approvedAt: 2 }).run()).rejects.toThrow(/UNIQUE/);
    await avatar({ player: 2 }).run();
  });

  it('never reuses an id, so a version never repeats', async () => {
    await avatar({}).run();
    const first = (await db().prepare('SELECT max(id) AS id FROM avatars').first<{ id: number }>())!.id;
    await db().prepare('DELETE FROM avatars').run();
    await avatar({}).run();
    const second = (await db().prepare('SELECT max(id) AS id FROM avatars').first<{ id: number }>())!.id;
    expect(second).toBeGreaterThan(first);
  });

  it('checks the notice kind and reason, one per player', async () => {
    const notice = (kind: string, reason: string) =>
      db().prepare('INSERT INTO avatar_notices (player_id, kind, reason, at) VALUES (1, ?1, ?2, 0)').bind(kind, reason);
    await expect(notice('hidden', 'r').run()).rejects.toThrow(/CHECK/);
    await expect(notice('rejected', '').run()).rejects.toThrow(/CHECK/);
    await expect(notice('rejected', 'x'.repeat(301)).run()).rejects.toThrow(/CHECK/);
    await notice('removed', 'x'.repeat(300)).run();
    await expect(notice('rejected', 'again').run()).rejects.toThrow(/UNIQUE|PRIMARY/);
  });
});
