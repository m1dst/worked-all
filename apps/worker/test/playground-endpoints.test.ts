/** 010 T005: `GET /playground` and `GET /contests/:id/document` (contracts/http.md). */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import ctyTest from '../../../contests/presets/__fixtures__/_shared/cty-test.dat?raw';
import wae2027 from '../../../contests/presets/wae-2027.json';
import { clearPublicMemo } from '../src/public/cache.js';
import { runAllStages } from '../src/refdata/country-stages.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { client, DAY, loadLists, registerContest, T0 } from './client.js';
import { countingDb } from './helpers.js';

const noFetch = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
async function applyCountry(): Promise<void> {
  const r = await runAllStages({
    store: createD1RefStore(env.DB),
    now: T0 - 40 * DAY,
    fetch: noFetch,
    cursor: null,
    text: ctyTest,
    sourceUrl: 'import:cty-test.dat',
  });
  if (r.at(-1)?.outcome !== 'applied') throw new Error('country import failed');
}

const secure = (h: Headers) => {
  expect(h.get('X-Content-Type-Options')).toBe('nosniff');
  expect(h.get('Set-Cookie')).toBeNull();
};

describe('GET /playground', () => {
  it('before any data: no country version, shipped lists only, no contests', async () => {
    const r = await client().get('/playground');
    expect(r.status).toBe(200);
    secure(r.headers);
    expect(r.json.local).toBe(false);
    expect(r.json.country).toBeNull();
    expect(r.json.contests).toEqual([]);
    expect((r.json.lists as { name: string }[]).map((l) => l.name)).toEqual(expect.arrayContaining(['uk-ei-squares']));
  });

  it('reports the country version, every list version (no entries), and public contests only', async () => {
    await applyCountry();
    await loadLists({ members: ['G0TST', 'M0KYB'], invited: [{ value: 'G4AND', group: 'ANDOVER' }] });
    await registerContest({ ...wae2027, id: 'open-one' }, 'open');
    await registerContest({ ...wae2027, id: 'draft-one', title: 'Secret draft' }, 'draft');
    const r = await client().get('/playground');
    expect(r.json.country).toEqual({ version: expect.any(String) });
    const lists = r.json.lists as { name: string; version: string }[];
    expect(lists).toEqual(
      expect.arrayContaining([
        { name: 'members', version: expect.stringMatching(/^members@\d+$/) },
        { name: 'invited', version: expect.stringMatching(/^invited@\d+$/) },
      ]),
    );
    expect(JSON.stringify(r.json)).not.toMatch(/G0TST|M0KYB|G4AND/);
    expect(r.json.contests).toEqual([{ id: 'open-one', title: wae2027.title, status: 'open' }]);
    expect(JSON.stringify(r.json)).not.toContain('draft-one');
  });

  it('computes with at most 3 queries, then serves from the cache until a list changes', async () => {
    await applyCountry();
    clearPublicMemo();
    const counting = countingDb(env.DB);
    await client({ env: { DB: counting.db } }).get('/playground');
    // The version, the stored copy, three to compute, one to store.
    expect(counting.queries()).toBeLessThanOrEqual(6);
    counting.reset();
    await client({ env: { DB: counting.db } }).get('/playground');
    expect(counting.queries()).toBe(1);
    await loadLists({ members: ['G0TST'] });
    counting.reset();
    const after = await client({ env: { DB: counting.db } }).get('/playground');
    expect(after.json.lists).toEqual(expect.arrayContaining([{ name: 'members', version: expect.stringMatching(/^members@[1-9]\d*$/) }]));
    expect(counting.queries()).toBeGreaterThan(1);
  });
});

describe('GET /contests/:id/document', () => {
  it("returns an open contest's stored rules", async () => {
    await registerContest({ ...wae2027, id: 'open-one' }, 'open');
    const r = await client().get('/contests/open-one/document');
    expect(r.status).toBe(200);
    secure(r.headers);
    expect(r.json).toMatchObject({ id: 'open-one', title: wae2027.title, status: 'open' });
    expect(r.json.rules.leaderboards).toEqual(wae2027.leaderboards);
  });

  it('gives the same NOT_FOUND for a draft and an unknown id', async () => {
    await registerContest({ ...wae2027, id: 'draft-one' }, 'draft');
    const draft = await client().get('/contests/draft-one/document');
    const unknown = await client().get('/contests/no-such/document');
    expect(draft.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(draft.json.error).toEqual({ ...unknown.json.error });
  });

  it('computes with one query and follows the rules hash', async () => {
    await registerContest({ ...wae2027, id: 'open-one' }, 'open');
    clearPublicMemo();
    const counting = countingDb(env.DB);
    await client({ env: { DB: counting.db } }).get('/contests/open-one/document');
    expect(counting.queries()).toBeLessThanOrEqual(4);
    counting.reset();
    await client({ env: { DB: counting.db } }).get('/contests/open-one/document');
    expect(counting.queries()).toBe(1);
  });
});
