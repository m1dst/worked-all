/** 033 T016, T017 (contracts/http.md): the Year on the Air music, served with byte ranges, and its credit in config. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { readMusic } from '../../src/wrapped/music.js';
import { MUSIC_KEY } from '../../src/settings.js';
import { client } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';

const CHUNK = 98_304;
const SIZE = 250_000;
const VERSION = 1_765_650_000;
const FILE = Uint8Array.from({ length: SIZE }, (_, i) => (i * 7 + 3) % 251);

async function storeMusic(details: Record<string, unknown> = {}) {
  const stmts = [];
  for (let seq = 0; seq * CHUNK < SIZE; seq++)
    stmts.push(env.DB.prepare('INSERT INTO soundtrack_chunks (seq, bytes) VALUES (?1, ?2)').bind(seq, FILE.slice(seq * CHUNK, (seq + 1) * CHUNK)));
  const value = {
    version: VERSION,
    type: 'audio/wav',
    size: SIZE,
    chunks: 3,
    sha256: 'a'.repeat(64),
    title: 'Test Tune',
    artist: 'Test Band',
    licence: 'Test Licence',
    ...details,
  };
  stmts.push(env.DB.prepare('INSERT INTO settings (key, value_json, updated_at) VALUES (?1, ?2, ?3)').bind(MUSIC_KEY, JSON.stringify(value), VERSION));
  await env.DB.batch(stmts);
}
const URL_NOW = `/wrapped/music?v=${VERSION}`;
const range = (r: string) => client().raw('GET', URL_NOW, { Range: r });

describe('GET /wrapped/music', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('is not there when no music is set, or without the current version', async () => {
    expect((await client().raw('GET', URL_NOW)).status).toBe(404);
    await storeMusic();
    expect((await client().raw('GET', '/wrapped/music')).status).toBe(404);
    expect((await client().raw('GET', `/wrapped/music?v=${VERSION - 1}`)).status).toBe(404);
  });

  it('serves the whole file, cached for good, ranges offered', async () => {
    await storeMusic();
    const r = await client().raw('GET', URL_NOW);
    expect(r.status).toBe(200);
    expect(r.bytes).toEqual(FILE);
    expect(r.headers.get('Content-Type')).toBe('audio/wav');
    expect(r.headers.get('Content-Length')).toBe(String(SIZE));
    expect(r.headers.get('Accept-Ranges')).toBe('bytes');
    expect(r.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('serves single byte ranges, across chunks too', async () => {
    await storeMusic();
    const cases: [string, number, number][] = [
      ['bytes=0-1', 0, 1],
      ['bytes=98300-98310', 98_300, 98_310],
      ['bytes=200000-', 200_000, SIZE - 1],
      ['bytes=-10', SIZE - 10, SIZE - 1],
      ['bytes=249990-999999', 249_990, SIZE - 1],
    ];
    for (const [h, a, b] of cases) {
      const r = await range(h);
      expect(r.status, h).toBe(206);
      expect(r.headers.get('Content-Range'), h).toBe(`bytes ${a}-${b}/${SIZE}`);
      expect(r.headers.get('Content-Length'), h).toBe(String(b - a + 1));
      expect(r.bytes, h).toEqual(FILE.slice(a, b + 1));
    }
  });

  it('answers a multi-range or malformed header with the whole file', async () => {
    await storeMusic();
    for (const h of ['bytes=0-1,5-6', 'bytes=abc', 'items=0-1', 'bytes=5-2']) {
      const r = await range(h);
      expect(r.status, h).toBe(200);
      expect(r.bytes.length, h).toBe(SIZE);
    }
  });

  it('refuses a range past the end', async () => {
    await storeMusic();
    const r = await range(`bytes=${SIZE}-`);
    expect(r.status).toBe(416);
    expect(r.headers.get('Content-Range')).toBe(`bytes */${SIZE}`);
  });

  it('HEAD gives the headers without the bytes', async () => {
    await storeMusic();
    const r = await client().raw('HEAD', URL_NOW);
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Length')).toBe(String(SIZE));
    expect(r.bytes.length).toBe(0);
  });

  it('costs at most 2 statements, and a range reads only its chunks', async () => {
    await storeMusic();
    const whole = countingDb(env.DB);
    await readMusic(whole.db, String(VERSION), null, 'GET');
    expect(whole.queries()).toBeLessThanOrEqual(2);
    const part = countingDb(env.DB);
    const r = await readMusic(part.db, String(VERSION), 'bytes=0-1', 'GET');
    expect(r.status).toBe(206);
    expect(part.queries()).toBeLessThanOrEqual(2);
    expect(part.rowsRead()).toBeLessThan(whole.rowsRead());
    const head = countingDb(env.DB);
    await readMusic(head.db, String(VERSION), null, 'HEAD');
    expect(head.queries()).toBe(1);
  });

  it('treats a setting that does not match its rules as no music', async () => {
    for (const bad of [{ size: 0 }, { size: 2_000_001 }, { chunks: 4 }, { type: 'image/png' }, { sha256: 'xyz' }, { title: '' }, { artist: 'x'.repeat(121) }]) {
      await resetDb();
      await storeMusic(bad);
      expect((await client().raw('GET', URL_NOW)).status, JSON.stringify(bad)).toBe(404);
    }
  });
});

describe('config.music', () => {
  beforeEach(() => resetDb());

  it('is null with no music', async () => {
    expect((await client().get('/config')).json).toMatchObject({ music: null });
  });

  it('gives the address and the credit when music is set, without another statement', async () => {
    await storeMusic();
    expect((await client().get('/config')).json).toMatchObject({
      music: { url: `/api/v1/wrapped/music?v=${VERSION}`, title: 'Test Tune', artist: 'Test Band', licence: 'Test Licence' },
    });
    const { loadSettings } = await import('../../src/settings.js');
    const c = countingDb(env.DB);
    const s = await loadSettings(c.db);
    expect(c.queries()).toBe(1);
    expect(s.music?.title).toBe('Test Tune');
  });
});
