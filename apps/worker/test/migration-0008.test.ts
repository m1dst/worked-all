/**
 * 015 T003: migration 0008 adds the scheduler heartbeat (one row only) and each job's count of
 * consecutive failures (default 0, so existing rows read 0).
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;

describe('migration 0008_watch', () => {
  beforeEach(() => resetDb());

  it('creates scheduler_heartbeat with one row at most', async () => {
    const cols = (await db().prepare('PRAGMA table_info(scheduler_heartbeat)').all<{ name: string }>()).results.map((c) => c.name);
    expect(cols).toEqual(['id', 'at']);
    await db().prepare('INSERT INTO scheduler_heartbeat (id, at) VALUES (1, 100)').run();
    await expect(db().prepare('INSERT INTO scheduler_heartbeat (id, at) VALUES (2, 100)').run()).rejects.toThrow(/CHECK/);
    await expect(db().prepare('INSERT INTO scheduler_heartbeat (id, at) VALUES (1, 200)').run()).rejects.toThrow(/UNIQUE|PRIMARY/);
  });

  it('adds job_state.failures, defaulting to 0 for every job', async () => {
    const rows = (await db().prepare('SELECT job, failures FROM job_state ORDER BY job').all<{ job: string; failures: number }>()).results;
    expect(rows.length).toBeGreaterThanOrEqual(8);
    expect(rows.every((r) => r.failures === 0)).toBe(true);
    await expect(db().prepare("UPDATE job_state SET failures = NULL WHERE job = 'prune'").run()).rejects.toThrow(/NOT NULL/);
  });
});
