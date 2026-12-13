/** 029 T004: migration 0017 adds Year on the Air's editions, member and club rows, and each member's choice (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../helpers.js';

const db = () => env.DB;
const year = (y: number, from = 0, to = 10) =>
  db()
    .prepare('INSERT INTO wrapped_years (year, period_from, period_to, country_version, published_at, members) VALUES (?1, ?2, ?3, ?4, 0, 0)')
    .bind(y, from, to, 'cty-1')
    .run();
const member = (y: number, json: string) => db().prepare('INSERT INTO wrapped_members (year, player_id, figures_json) VALUES (?1, 1, ?2)').bind(y, json).run();
const club = (y: number, json: string) => db().prepare('INSERT INTO wrapped_club (year, figures_json) VALUES (?1, ?2)').bind(y, json).run();
const count = async (t: string) => (await db().prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n;

describe('migration 0017_year_wrapped', () => {
  beforeEach(async () => {
    await resetDb();
    await db().prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'G4WRA', 0, 0)").run();
  });

  it("adds players.wrapped_choice, 'public' by default, and only public, private or none", async () => {
    expect((await db().prepare('SELECT wrapped_choice AS c FROM players WHERE id = 1').first<{ c: string }>())!.c).toBe('public');
    for (const c of ['private', 'none', 'public']) await db().prepare('UPDATE players SET wrapped_choice = ?1 WHERE id = 1').bind(c).run();
    await expect(db().prepare("UPDATE players SET wrapped_choice = 'hidden' WHERE id = 1").run()).rejects.toThrow(/CHECK/);
  });

  it('checks the year and the period', async () => {
    await year(2026);
    await expect(year(1999)).rejects.toThrow(/CHECK/);
    await expect(year(3000)).rejects.toThrow(/CHECK/);
    await expect(year(2027, 10, 10)).rejects.toThrow(/CHECK/);
  });

  it('keeps member rows to 8192 characters and club rows to 16384', async () => {
    await year(2026);
    await member(2026, 'x'.repeat(8192));
    await db().prepare('DELETE FROM wrapped_members').run();
    await expect(member(2026, 'x'.repeat(8193))).rejects.toThrow(/CHECK/);
    await club(2026, 'x'.repeat(16384));
    await db().prepare('DELETE FROM wrapped_club').run();
    await expect(club(2026, 'x'.repeat(16385))).rejects.toThrow(/CHECK/);
  });

  it('deleting an edition removes its member and club rows; deleting a player removes theirs', async () => {
    await year(2026);
    await member(2026, '{}');
    await club(2026, '{}');
    await db().prepare('DELETE FROM wrapped_years WHERE year = 2026').run();
    expect([await count('wrapped_members'), await count('wrapped_club')]).toEqual([0, 0]);
    await year(2026);
    await member(2026, '{}');
    await db().prepare('DELETE FROM players WHERE id = 1').run();
    expect(await count('wrapped_members')).toBe(0);
  });
});
