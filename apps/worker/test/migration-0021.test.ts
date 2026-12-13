/** 031 T003: migration 0021 adds the newsletter's issues, the activity line's key, and widens two CHECK lists (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const issue = (over: Record<string, unknown> = {}) => {
  const row = {
    week: '2027-W09',
    state: 'prepared',
    note: null,
    subject: 's',
    html: '<p>x</p>',
    text: 'x',
    reason: null,
    failure: null,
    cursor: null,
    facts_json: '{}',
    ...over,
  };
  return db()
    .prepare(
      'INSERT OR REPLACE INTO newsletter_issues (week, state, note, subject, html, text, reason, failure, cursor, facts_json, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 0)',
    )
    .bind(row.week, row.state, row.note, row.subject, row.html, row.text, row.reason, row.failure, row.cursor, row.facts_json)
    .run();
};

describe('migration 0021_newsletter', () => {
  beforeEach(() => resetDb(env.DB));

  it('newsletter_issues: one row per ISO week, its states and its limits', async () => {
    await issue();
    for (const state of ['preparing', 'prepared', 'held', 'sent', 'failed', 'skipped']) await issue({ state });
    await expect(issue({ state: 'queued' })).rejects.toThrow(/CHECK/);
    await expect(issue({ week: '2027-W9' })).rejects.toThrow(/CHECK/);
    await expect(issue({ note: 'x'.repeat(1001) })).rejects.toThrow(/CHECK/);
    await expect(issue({ subject: 'x'.repeat(201) })).rejects.toThrow(/CHECK/);
    await expect(issue({ html: 'x'.repeat(102_401) })).rejects.toThrow(/CHECK/);
    await expect(issue({ text: 'x'.repeat(51_201) })).rejects.toThrow(/CHECK/);
    await expect(issue({ reason: 'x'.repeat(301) })).rejects.toThrow(/CHECK/);
    await expect(issue({ failure: 'x'.repeat(201) })).rejects.toThrow(/CHECK/);
    await expect(issue({ cursor: 'x'.repeat(65) })).rejects.toThrow(/CHECK/);
    await expect(issue({ facts_json: 'not json' })).rejects.toThrow(/CHECK/);
    await issue({ note: 'x'.repeat(1000) });
  });

  it('activity.key: nullable, at most 200 characters', async () => {
    const cols = (await db().prepare('PRAGMA table_info(activity)').all<{ name: string; notnull: number }>()).results;
    expect(cols.find((c) => c.name === 'key')).toMatchObject({ notnull: 0 });
    const sql = (await db().prepare("SELECT sql FROM sqlite_master WHERE name = 'activity'").first<{ sql: string }>())!.sql;
    expect(sql).toMatch(/key TEXT CHECK \(key IS NULL OR length\(key\) <= 200\)/);
  });

  it('job_state takes the newsletter job', async () => {
    await db().prepare("INSERT OR REPLACE INTO job_state (job) VALUES ('newsletter')").run();
    await expect(db().prepare("INSERT INTO job_state (job) VALUES ('nope')").run()).rejects.toThrow(/CHECK/);
  });

  it('organiser_notices takes newsletter.failed', async () => {
    await db().prepare("INSERT INTO organiser_notices (at, kind, text) VALUES (1, 'newsletter.failed', 'x')").run();
    await expect(db().prepare("INSERT INTO organiser_notices (at, kind, text) VALUES (1, 'nope', 'x')").run()).rejects.toThrow(/CHECK/);
  });
});
