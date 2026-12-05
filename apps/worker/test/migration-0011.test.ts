/**
 * 023 T006: migration 0011 creates contest_secrets with its checks, and its triggers only accept a
 * scope whose fingerprint is committed in the contest's current rules_json (data-model §4).
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const SALT = '0123456789abcdef0123456789abcdef';
const FP = 'a'.repeat(64);
const FP2 = 'b'.repeat(64);

const rules = (commitments: { scope: string; fingerprint: string }[]) => JSON.stringify({ secretBonuses: { multipliers: [2, 3], commitments } });
const contestStmt = (json: string) =>
  db()
    .prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('c1', 'C', 'draft', ?1, 'h', 0, 1, 2, 0, 0)",
    )
    .bind(json);
const secretStmt = (over: Record<string, unknown> = {}) => {
  const r = { scope: 'jan', salt: SALT, rules_json: '[]', fingerprint: FP, ...over };
  return db()
    .prepare("INSERT INTO contest_secrets (contest_id, scope, salt, rules_json, fingerprint, stored_at) VALUES ('c1', ?1, ?2, ?3, ?4, 0)")
    .bind(r.scope, r.salt, r.rules_json, r.fingerprint);
};

describe('migration 0011_secret_bonuses', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('creates the table', async () => {
    const cols = (await db().prepare('PRAGMA table_info(contest_secrets)').all<{ name: string }>()).results.map((c) => c.name);
    expect(cols).toEqual(['contest_id', 'scope', 'salt', 'rules_json', 'fingerprint', 'stored_at']);
  });

  it('checks the scope, salt (32 hex), rules (a JSON array) and fingerprint (64 hex)', async () => {
    await contestStmt(rules([{ scope: 'jan', fingerprint: FP }])).run();
    for (const bad of [
      { scope: '' },
      { scope: 'x'.repeat(49) },
      { salt: SALT.slice(1) },
      { salt: SALT.toUpperCase() },
      { rules_json: '{}' },
      { rules_json: 'nope' },
      { fingerprint: FP.slice(1) },
      { fingerprint: 'z' + FP.slice(1) },
    ])
      await expect(secretStmt(bad).run(), JSON.stringify(bad)).rejects.toThrow(/CHECK|committed/);
    await secretStmt().run();
  });

  it('accepts only a fingerprint committed in the contest, on insert and update', async () => {
    await contestStmt(rules([{ scope: 'jan', fingerprint: FP }])).run();
    await expect(secretStmt({ fingerprint: FP2 }).run()).rejects.toThrow(/committed in its contest/);
    await expect(secretStmt({ scope: 'feb' }).run()).rejects.toThrow(/committed in its contest/);
    await secretStmt().run();
    await expect(db().prepare("UPDATE contest_secrets SET fingerprint = ?1 WHERE contest_id = 'c1'").bind(FP2).run()).rejects.toThrow(
      /committed in its contest/,
    );
    // Once the contest commits the new fingerprint, the row may follow it (an amendment).
    await db()
      .prepare("UPDATE contests SET rules_json = ?1 WHERE id = 'c1'")
      .bind(rules([{ scope: 'jan', fingerprint: FP2 }]))
      .run();
    await db().prepare("UPDATE contest_secrets SET fingerprint = ?1, salt = ?2 WHERE contest_id = 'c1'").bind(FP2, 'f'.repeat(32)).run();
  });

  it('a batch must write the contest before its secrets', async () => {
    await db().batch([contestStmt(rules([{ scope: 'jan', fingerprint: FP }])), secretStmt()]);
    await resetDb();
    await expect(db().batch([secretStmt(), contestStmt(rules([{ scope: 'jan', fingerprint: FP }]))])).rejects.toThrow(/committed in its contest/);
    expect((await db().prepare('SELECT count(*) AS n FROM contests').first<{ n: number }>())?.n).toBe(0);
  });
});
