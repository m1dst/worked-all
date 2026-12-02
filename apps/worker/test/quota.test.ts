/** 005 T017: the daily rows-written guard (research R9). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { DAY, registerAs } from './client.js';
import { resetDb } from './helpers.js';
import { NOW, recordsOf, setupWae, token } from './scoring-helpers.js';
import { dayOf } from '../src/scoring/usage.js';

const records = recordsOf(g4oed1200);

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
});

describe('daily write guard', () => {
  it('stops uploads at 70,000 rows until 00:00 UTC, and records D1 rows written', async () => {
    const { c } = await registerAs('G4OED', { now: NOW });
    const batch = () => ({ importToken: token(), batchIndex: 0, batchCount: 1, records: records.slice(0, 100) });
    const ok = await c.post('/imports', batch());
    expect(ok.status).toBe(200);
    const used = await env.DB.prepare('SELECT rows_written, uploads FROM usage_daily WHERE day = ?1')
      .bind(dayOf(NOW))
      .first<{ rows_written: number; uploads: number }>();
    expect(used!.uploads).toBe(1);
    expect(used!.rows_written).toBeGreaterThan(ok.json.batch.accepted);

    await env.DB.prepare('UPDATE usage_daily SET rows_written = 70000 WHERE day = ?1').bind(dayOf(NOW)).run();
    const refused = await c.post('/imports', batch());
    expect(refused.status).toBe(503);
    expect(refused.json.error.code).toBe('QUOTA_EXCEEDED');
    expect(refused.json.error.details.resumesAt).toBe('2027-12-03T00:00:00Z');
    expect((await c.get('/scoring/bootstrap')).json).toMatchObject({ uploadsOpen: false, resumesAt: '2027-12-03T00:00:00Z' });

    c.now = NOW + DAY;
    expect((await c.post('/imports', batch())).status).toBe(200);
  });
});
