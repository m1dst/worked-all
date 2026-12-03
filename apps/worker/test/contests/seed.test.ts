/** 011 T021: a Bingo contest's seed is created once, at publish, with the frozen members and fingerprint; it is revealed when uploads close. */
import { env } from 'cloudflare:test';
import { bingoDrawSet, type Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import wae2027 from '../../../../contests/presets/wae-2027.json';
import { revealedSeed, seedFingerprint } from '../../src/contests/seed.js';
import { BINGO_CLOSE, BINGO_ID, bingo2027, seedRow } from '../bingo-helpers.js';
import { registerContest } from '../client.js';
import { resetDb } from '../helpers.js';
import { runCommand } from '../../../../scripts/refdata/commands.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';

beforeEach(() => resetDb());

const PREFIX_INITIALS = bingoDrawSet(bingo2027, { countryTable: { entities: [] } as never, countryVersion: 'none', lists: {} });

describe('seed creation', () => {
  it('a draft has no seed; publishing creates exactly one: 32 hex, the sorted members and their fingerprint', async () => {
    await registerContest(bingo2027, 'draft');
    expect(await seedRow()).toBeNull();
    await registerContest(bingo2027, 'published');
    const s = (await seedRow())!;
    expect(s.seed).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.parse(s.members)).toEqual(PREFIX_INITIALS);
    expect(PREFIX_INITIALS).toHaveLength(34);
    expect(s.fingerprint).toBe(await seedFingerprint(BINGO_ID, s.seed, PREFIX_INITIALS));
    expect(s.fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it('publishing again or opening never replaces the seed', async () => {
    await registerContest(bingo2027, 'published');
    const first = await seedRow();
    await registerContest(bingo2027, 'published');
    await registerContest(bingo2027, 'open');
    await registerContest(bingo2027, 'closed');
    expect(await seedRow()).toEqual(first);
    expect((await env.DB.prepare('SELECT count(*) AS n FROM contest_seeds').first<{ n: number }>())!.n).toBe(1);
  });

  it('registering straight to open seeds it too; a non-Bingo contest gets none', async () => {
    await registerContest(bingo2027, 'open');
    await registerContest(wae2027, 'open');
    expect((await seedRow())!.seed).toMatch(/^[0-9a-f]{32}$/);
    expect(await seedRow('wae-2027')).toBeNull();
  });

  it('two contests get different seeds (a secure random source)', async () => {
    await registerContest(bingo2027, 'published');
    await registerContest({ ...bingo2027, id: 'bingo-2027b' } as Contest, 'published');
    expect((await seedRow())!.seed).not.toBe((await seedRow('bingo-2027b'))!.seed);
  });

  it('a country-file Bingo contest with no country file is refused before anything is written', async () => {
    const eu = {
      ...bingo2027,
      entity: { of: 'country', label: 'country', validSet: { countryFile: { continent: 'EU' } } },
      bingo: { ...bingo2027.bingo!, size: 3 },
    } as Contest;
    const r = await runCommand(
      {
        store: createD1RefStore(env.DB),
        now: 0,
        actor: 'test',
        fetch: (() => Promise.reject(new Error('offline'))) as never,
        readFile: async () => JSON.stringify(eu),
      },
      ['contest', 'register', 'c.json', '--status', 'published', '--reason', 'test'],
    );
    expect(r.code).not.toBe(0);
    expect(r.text).toMatch(/draw from the country file.*Import one first/);
    expect(await env.DB.prepare('SELECT count(*) AS n FROM contests').first()).toEqual({ n: 0 });
    expect(await env.DB.prepare('SELECT count(*) AS n FROM contest_refdata').first()).toEqual({ n: 0 });
  });
});

describe('revealedSeed', () => {
  it('is null before uploads close and the seed from then on', async () => {
    await registerContest(bingo2027, 'open');
    const s = (await seedRow())!.seed;
    expect(await revealedSeed(env.DB, BINGO_ID, BINGO_CLOSE - 1)).toBeNull();
    expect(await revealedSeed(env.DB, BINGO_ID, BINGO_CLOSE)).toBe(s);
    expect(await revealedSeed(env.DB, 'wae-2027', BINGO_CLOSE + 1)).toBeNull();
  });
});
