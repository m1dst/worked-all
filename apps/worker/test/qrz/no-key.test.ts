/**
 * 032 T029 (SC-005, FR-003): a key kept on the device is found nowhere on the site. After adding a
 * device link, a relayed pull (and a refused one) and the records call, every table, every log line
 * and every response is searched for the key, in any case and in part.
 */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { qrzJob } from '../../src/qrz/job.js';
import { openKey } from '../../src/qrz/keys.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { loadLists, registerAs } from '../client.js';
import { resetDb } from '../helpers.js';

const KEY = 'QWER-7788-TYUI-9900';
const PARTS = ['QWER-7788', 'TYUI-9900', 'QWER7788', KEY.toLowerCase()];
const NOW = Date.UTC(2027, 1, 10, 12) / 1000;

describe('no device key on the site (SC-005)', () => {
  const lines: string[] = [];
  beforeEach(async () => {
    await resetDb();
    lines.length = 0;
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const)
      vi.spyOn(console, level).mockImplementation((...a: unknown[]) => void lines.push(a.map(String).join(' ')));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('is in no table, log line or response', async () => {
    let refuse = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(refuse ? 'RESULT=AUTH&REASON=invalid api key' : 'RESULT=OK&COUNT=1&LOGIDS=5')),
    );
    await loadLists({ members: ['M1ABC'] });
    const { c } = await registerAs('M1ABC', { now: NOW });
    const responses: unknown[] = [];
    const add = await c.post('/me/qrz/links', { callsign: 'M1ABC', key: KEY, storage: 'device' });
    responses.push(add.json);
    const id = add.json.link.id as number;
    responses.push((await c.post('/me/qrz/fetch', { linkId: id, key: KEY, options: { max: 1, logidsOnly: true } })).json);
    refuse = true;
    responses.push((await c.post('/me/qrz/fetch', { linkId: id, key: KEY, options: { max: 1 } })).json);
    responses.push((await c.post(`/me/qrz/links/${id}/records`, { pairs: [], removed: [] })).json);
    responses.push((await c.get('/me/qrz')).json);

    const tables = (
      await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>()
    ).results;
    let dump = '';
    for (const t of tables) dump += JSON.stringify((await env.DB.prepare(`SELECT * FROM "${t.name}"`).all()).results);
    expect(tables.length).toBeGreaterThan(20);
    expect(dump).toContain('qrz.pull');
    const everything = [dump, JSON.stringify(responses), lines.join('\n')].join('\n').toUpperCase();
    for (const part of PARTS) expect(everything).not.toContain(part.toUpperCase());
  });

  it('a key kept on the site is only its sealed form, after an add, a job pull, Pull now and a refusal (T036)', async () => {
    let refuse = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(refuse ? 'RESULT=AUTH&REASON=invalid api key' : 'RESULT=FAIL&REASON=no log entries found&COUNT=0')),
    );
    await env.DB.prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('year', 'T', 'open', '{}', 'h', ?1, ?2, ?2, 0, 0)",
    )
      .bind(Date.UTC(2027, 0, 1) / 1000, NOW + 300 * 86400)
      .run();
    await loadLists({ members: ['M1ABC'] });
    const { c } = await registerAs('M1ABC', { now: NOW });
    const responses: unknown[] = [];
    const add = await c.post('/me/qrz/links', { callsign: 'M1ABC', key: KEY, storage: 'site' });
    responses.push(add.json);
    const id = add.json.link.id as number;
    await env.DB.prepare('UPDATE qrz_links SET next_due_at = ?2 WHERE id = ?1')
      .bind(id, NOW - 1)
      .run();
    const E = env as unknown as WorkerEnv;
    responses.push(await qrzJob({ store: createD1RefStore(env.DB), env: E, now: NOW, fetch: globalThis.fetch, cursor: null }));
    responses.push((await c.post(`/me/qrz/links/${id}/pull`, {})).json);
    refuse = true;
    await env.DB.prepare('UPDATE qrz_links SET next_due_at = ?2 WHERE id = ?1')
      .bind(id, NOW - 1)
      .run();
    responses.push(await qrzJob({ store: createD1RefStore(env.DB), env: E, now: NOW, fetch: globalThis.fetch, cursor: null }));
    responses.push((await c.get('/me/qrz')).json);

    const row = await env.DB.prepare('SELECT sealed_key, paused FROM qrz_links WHERE id = ?1').bind(id).first<{ sealed_key: string; paused: string }>();
    expect(row!.paused).toBe('refused');
    expect(await openKey(E, { id, sealed_key: row!.sealed_key })).toBe(KEY);
    const tables = (
      await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>()
    ).results;
    let dump = '';
    for (const t of tables) dump += JSON.stringify((await env.DB.prepare(`SELECT * FROM "${t.name}"`).all()).results);
    expect(dump).toContain(row!.sealed_key);
    expect(dump).toContain('qrz.pull');
    const everything = [dump, JSON.stringify(responses), lines.join('\n')].join('\n').toUpperCase();
    for (const part of PARTS) expect(everything).not.toContain(part.toUpperCase());
  });
});
