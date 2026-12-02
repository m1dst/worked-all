/** 008 T002: migration 0006 creates the amendments table with its limits (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;

const amend = (over: Record<string, unknown> = {}) => {
  const r = { from_hash: 'a', to_hash: 'b', from_rules_json: '{}', summary: 'Bands: added 4m', reason: 'AGM', ...over };
  return db()
    .prepare(
      `INSERT INTO contest_amendments (contest_id, from_hash, to_hash, from_rules_json, summary, reason, amended_by, amended_at)
       VALUES ('c1', ?1, ?2, ?3, ?4, ?5, 'organiser:t', 0)`,
    )
    .bind(r.from_hash, r.to_hash, r.from_rules_json, r.summary, r.reason)
    .run();
};

describe('migration 0006_amendments', () => {
  beforeEach(async () => {
    await resetDb();
    await db()
      .prepare(
        "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('c1', 'C', 'open', '{}', 'b', 0, 1, 2, 0, 0)",
      )
      .run();
  });

  it('creates the table and its index', async () => {
    const names = (await db().prepare("SELECT name FROM sqlite_master WHERE type IN ('table','index')").all<{ name: string }>()).results.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['contest_amendments', 'contest_amendments_contest']));
    const cols = (await db().prepare('PRAGMA table_info(contest_amendments)').all<{ name: string }>()).results.map((c) => c.name);
    expect(cols).toEqual(['id', 'contest_id', 'from_hash', 'to_hash', 'from_rules_json', 'summary', 'reason', 'amended_by', 'amended_at']);
  });

  it('enforces its limits', async () => {
    await amend();
    await amend({ summary: 'x'.repeat(500), reason: 'y'.repeat(300), from_rules_json: 'z'.repeat(262144) });
    for (const bad of [
      { to_hash: 'a' },
      { summary: '' },
      { summary: 'x'.repeat(501) },
      { reason: '' },
      { reason: 'x'.repeat(301) },
      { from_rules_json: 'x'.repeat(262145) },
    ])
      await expect(amend(bad), JSON.stringify(bad).slice(0, 60)).rejects.toThrow(/CHECK/);
  });
});
