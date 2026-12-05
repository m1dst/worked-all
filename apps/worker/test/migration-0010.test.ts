/**
 * 024 T001: migration 0010 adds the organiser role and notices, and admits the daily
 * 'organiser-digest' job, keeping 0008's failures column.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;

describe('migration 0010_organisers', () => {
  beforeEach(() => resetDb());

  it('adds organisers (one row per player, email optional) and organiser_notices', async () => {
    const cols = (t: string) =>
      db()
        .prepare(`PRAGMA table_info(${t})`)
        .all<{ name: string }>()
        .then((r) => r.results.map((c) => c.name));
    expect(await cols('organisers')).toEqual([
      'player_id',
      'granted_at',
      'granted_by',
      'email',
      'email_set_at',
      'email_status',
      'digest_keys',
      'digest_sent_at',
    ]);
    expect(await cols('organiser_notices')).toEqual(['id', 'at', 'kind', 'text']);
  });

  it('rejects an unknown email status and notice kind', async () => {
    await db().prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (1, 'G0TST', 'active', 0, 0)").run();
    await expect(db().prepare("INSERT INTO organisers (player_id, granted_at, granted_by, email_status) VALUES (1, 0, 'x', 'maybe')").run()).rejects.toThrow();
    await expect(db().prepare("INSERT INTO organiser_notices (at, kind, text) VALUES (0, 'gossip', 'x')").run()).rejects.toThrow();
  });

  it("admits the 'organiser-digest' job and keeps failures", async () => {
    const cols = (await db().prepare('PRAGMA table_info(job_state)').all<{ name: string }>()).results.map((c) => c.name);
    expect(cols).toContain('failures');
    expect(await db().prepare("SELECT job FROM job_state WHERE job = 'organiser-digest'").first()).toEqual({ job: 'organiser-digest' });
  });
});
