/** 009 T006: `/health` and `/version` for the smoke checks and doctor (research R6). */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { client } from './client.js';

/** The real D1 binding, counting `prepare` calls. */
function countingDb(): { db: D1Database; count: () => number } {
  let n = 0;
  const real = env.DB;
  const db = new Proxy(real, {
    get(target, prop) {
      if (prop === 'prepare') {
        return (sql: string) => {
          n++;
          return target.prepare(sql);
        };
      }
      const v = Reflect.get(target, prop) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
  return { db, count: () => n };
}

const failingDb = {
  prepare() {
    throw new Error('D1 is unavailable');
  },
} as unknown as D1Database;

describe('GET /health', () => {
  it('answers ok after exactly one query, not cached', async () => {
    const counting = countingDb();
    const r = await client({ env: { DB: counting.db } }).get('/health');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true });
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(counting.count()).toBe(1);
  });

  it('answers 503 when the database fails', async () => {
    const r = await client({ env: { DB: failingDb } }).get('/health');
    expect(r.status).toBe(503);
    expect(r.json).toEqual({ ok: false });
    expect(r.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('GET /version', () => {
  it('reports APP_VERSION and BUILD_ID without touching the database', async () => {
    const r = await client({ env: { APP_VERSION: '0.1.42', BUILD_ID: 'abc1234-202612030812', DB: failingDb } }).get('/version');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ version: '0.1.42', build: 'abc1234-202612030812', builtAt: '2026-12-03T08:12:00Z' });
    expect(r.headers.get('Cache-Control')).toBe('no-store');
  });

  it('reports dev when unset', async () => {
    const r = await client({ env: { APP_VERSION: '', BUILD_ID: '' } }).get('/version');
    expect(r.json).toEqual({ version: 'dev', build: null, builtAt: null });
  });

  it('gives no build time for a build id of another shape (021)', async () => {
    expect((await client({ env: { BUILD_ID: 'local-dev' } }).get('/version')).json.builtAt).toBeNull();
    expect((await client({ env: { BUILD_ID: 'abc1234-202613990000' } }).get('/version')).json.builtAt).toBeNull();
  });
});
