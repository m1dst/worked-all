/**
 * 028 T012 (US1; FR-008, FR-012–FR-014, FR-018): flags beside country names in the entrant grid,
 * "What you need next" and the rules page's list of countries, only in contests that count
 * countries; none on the map; no extra statements.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import was2023 from '../../../../contests/presets/was-2023.json';
import { client, registerAs, registerContest, type Client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload } from '../scoring-helpers.js';
import { clearPublicMemo } from '../../src/public/cache.js';
import { entrantView, nextFor } from '../../src/public/entrant.js';
import { rulesView } from '../../src/public/contest.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';

let g: Client;
const squares = {
  ...was2023,
  id: 'was-test',
  period: { ...was2023.period, start: '2027-01-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
};
type Item = { id?: string; label: string; flag?: string };

beforeEach(async () => {
  await resetDb();
  clearPublicMemo();
  await setupWae(['G4OED', 'M1DST']);
  await registerContest(squares, 'open');
  ({ c: g } = await registerAs('G4OED', { now: NOW }));
  const { importId } = await upload(g, recordsOf(g4oed1200));
  await finishAll(g, importId);
});

describe('the entrant grid and map', () => {
  it('a country contest gives each grid row its flag, and the map none', async () => {
    const r = (await client({ now: NOW }).get('/contests/wae-2027/entrants/G4OED')).json;
    const byId = new Map((r.grid.entities as Item[]).map((e) => [e.id, e]));
    expect(byId.get('DL')).toMatchObject({ label: 'Germany', flag: 'de' });
    expect(byId.get('GM')?.flag).toBe('gb-sct');
    expect(byId.get('GM/s')?.flag).toBe('gb-sct');
    expect(byId.get('EA')?.flag).toBe('es');
    expect((r.grid.entities as Item[]).every((e) => typeof e.flag === 'string')).toBe(true);
    expect((r.map.points as Record<string, unknown>[]).some((p) => 'flag' in p)).toBe(false);
  });

  it('a grid-square contest has no flags', async () => {
    const r = (await client({ now: NOW }).get('/contests/was-test/entrants/G4OED')).json;
    expect((r.grid.entities as Item[]).some((e) => 'flag' in e)).toBe(false);
  });
});

describe('"What you need next"', () => {
  it('carries flags in a country contest', async () => {
    const pid = await playerId('G4OED');
    const r = await nextFor(env.DB, createD1RefStore(env.DB), 'wae-2027', pid, NOW);
    expect(r!.items.length).toBeGreaterThan(0);
    expect(r!.items.every((i: Item) => typeof i.flag === 'string')).toBe(true);
  });

  it('carries none in a grid-square contest', async () => {
    const r = await nextFor(env.DB, createD1RefStore(env.DB), 'was-test', await playerId('G4OED'), NOW);
    expect(r!.items.some((i: Item) => 'flag' in i)).toBe(false);
  });
});

describe('the rules page', () => {
  it('lists the countries that count, by name, each with its flag', async () => {
    const v = (await rulesView(env.DB, createD1RefStore(env.DB), 'wae-2027', NOW))!;
    const names = v.countries!.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en-GB')));
    expect(v.countries).toContainEqual({ id: 'G', name: 'England', flag: 'gb-eng' });
    expect(v.countries).toContainEqual({ id: 'GM/s', name: 'Shetland Islands', flag: 'gb-sct' });
    expect(v.countries!.some((c) => c.id === 'K')).toBe(false); // not in Europe
  });

  it('lists none for a contest that counts something else', async () => {
    expect((await rulesView(env.DB, createD1RefStore(env.DB), 'was-test', NOW))!.countries).toBeUndefined();
  });
});

describe('statements', () => {
  it('the entrant view, next and rules make the same number of statements as before flags', async () => {
    const store = createD1RefStore(env.DB);
    await entrantView(env.DB, store, 'wae-2027', 'G4OED', NOW); // warm the compiled-contest cache, as a live isolate is
    const count = async (f: (db: D1Database) => Promise<unknown>) => {
      const c = countingDb(env.DB);
      await f(c.db);
      return c.queries();
    };
    const pid = await playerId('G4OED');
    expect({
      entrant: await count((db) => entrantView(db, createD1RefStore(db), 'wae-2027', 'G4OED', NOW)),
      next: await count((db) => nextFor(db, createD1RefStore(db), 'wae-2027', pid, NOW)),
      rules: await count((db) => rulesView(db, createD1RefStore(db), 'wae-2027', NOW)),
    }).toEqual(BEFORE);
  });
});

/** Measured on the code before 028 (T012). */
const BEFORE = { entrant: 5, next: 7, rules: 7 };
