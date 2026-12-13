/** 031 T018 (research R7): each activity line keeps its credit's key; the public views never return it. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import m1dst300 from '../fixtures/logs/m1dst-300.adi?raw';
import { client, registerAs } from '../client.js';
import { resetDb } from '../helpers.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from '../scoring-helpers.js';

beforeEach(async () => {
  await resetDb();
  await setupWae(['M1DST']);
  const { c } = await registerAs('M1DST', { now: NOW });
  const { importId } = await upload(c, recordsOf(m1dst300));
  await finishAll(c, importId);
});

describe('activity.key', () => {
  it('is the key of a credit the entrant holds on that board', async () => {
    const lines = (
      await env.DB.prepare(
        `SELECT a.key, (SELECT COUNT(*) FROM credits c WHERE c.contest_id = a.contest_id AND c.player_id = a.player_id AND c.key = a.key) AS held
           FROM activity a`,
      ).all<{ key: string | null; held: number }>()
    ).results;
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      expect(l.key).not.toBeNull();
      expect(l.held).toBeGreaterThan(0);
    }
  });

  it('is never in the public activity or home views', async () => {
    const keys = (await env.DB.prepare('SELECT key FROM activity').all<{ key: string }>()).results.map((r) => r.key);
    const pub = client({ now: NOW });
    const lines = (await pub.get('/contests/wae-2027/activity')).json as Record<string, unknown>[];
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(Object.keys(l).sort()).toEqual(['callsign', 'contest', 'label', 'on']);
    const home = JSON.stringify((await pub.get('/home')).json);
    for (const k of keys) expect(home).not.toContain(`"${k}"`);
  });
});
