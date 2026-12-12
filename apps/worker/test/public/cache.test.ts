/** 006 T006: cached public responses, keyed by version. */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countingDb, resetDb } from '../helpers.js';
import { cachedJson, clearPublicMemo, PUBLIC_VIEWS_FORMAT } from '../../src/public/cache.js';

const NOW = 1_800_000_000;
let v = '1';
const versionStmt = (db: D1Database) => db.prepare('SELECT ?1 AS v').bind(v);

beforeEach(async () => {
  await resetDb();
  clearPublicMemo();
  v = '1';
});
afterEach(() => vi.restoreAllMocks());

describe('cachedJson', () => {
  it('computes once per version, serves stored JSON on a match, and reads little on a hit', async () => {
    const compute = vi.fn(async () => ({ n: Number(v) }));
    expect(await cachedJson(env.DB, 'board:x:y', versionStmt(env.DB), compute, NOW)).toBe('{"n":1}');
    clearPublicMemo(); // as another isolate would
    const counted = countingDb(env.DB);
    expect(await cachedJson(counted.db, 'board:x:y', versionStmt(counted.db), compute, NOW)).toBe('{"n":1}');
    expect(compute).toHaveBeenCalledTimes(1);
    expect(counted.queries()).toBeLessThanOrEqual(2);
    // The isolate memo: same version, no stored-row read.
    const again = countingDb(env.DB);
    await cachedJson(again.db, 'board:x:y', versionStmt(again.db), compute, NOW);
    expect(again.queries()).toBe(1);
    v = '2';
    expect(await cachedJson(env.DB, 'board:x:y', versionStmt(env.DB), compute, NOW)).toBe('{"n":2}');
    expect(compute).toHaveBeenCalledTimes(2);
    expect(await env.DB.prepare("SELECT version FROM public_cache WHERE key = 'board:x:y'").first()).toEqual({ version: `${PUBLIC_VIEWS_FORMAT}|2` });
  });

  it('serves an oversize response uncached and logs only a count', async () => {
    const logs: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((m: unknown) => void logs.push(String(m)));
    const big = { s: 'G4OED'.repeat(250_000) };
    expect((await cachedJson(env.DB, 'entrant:x:G4OED', versionStmt(env.DB), async () => big, NOW)).length).toBeGreaterThan(1_048_576);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM public_cache').first()).toEqual({ n: 0 });
    expect(logs.join('\n')).toMatch(/"event":"public_cache_oversize","kind":"entrant","bytes":\d+/);
    expect(logs.join('\n')).not.toContain('G4OED');
  });
});
