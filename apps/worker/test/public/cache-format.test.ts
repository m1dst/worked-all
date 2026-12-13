/** 028 T009 (research R13): a change to a public response's shape rebuilds what was cached before. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDb } from '../helpers.js';
import { cachedJson, clearPublicMemo, PUBLIC_VIEWS_FORMAT } from '../../src/public/cache.js';

const NOW = 1_800_000_000;
const versionStmt = (db: D1Database) => db.prepare("SELECT '7' AS v");

beforeEach(async () => {
  await resetDb();
  clearPublicMemo();
});

describe('PUBLIC_VIEWS_FORMAT', () => {
  it('is part of the version stored with a cached response', async () => {
    await cachedJson(env.DB, 'board:x:y', versionStmt(env.DB), async () => ({ a: 1 }), NOW);
    const row = await env.DB.prepare("SELECT version FROM public_cache WHERE key = 'board:x:y'").first<{ version: string }>();
    expect(row?.version).toBe(`${PUBLIC_VIEWS_FORMAT}|7`);
  });

  it('does not serve a response stored under an earlier format, for the same data version', async () => {
    // As a Worker before this feature stored it: the bare data version.
    await env.DB.prepare("INSERT INTO public_cache (key, version, json, created_at) VALUES ('board:x:y', '7', '{\"old\":true}', ?1)").bind(NOW).run();
    const compute = vi.fn(async () => ({ flag: 'gb-eng' }));
    expect(await cachedJson(env.DB, 'board:x:y', versionStmt(env.DB), compute, NOW)).toBe('{"flag":"gb-eng"}');
    expect(compute).toHaveBeenCalledTimes(1);
  });
});
