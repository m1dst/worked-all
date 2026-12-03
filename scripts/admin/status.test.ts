/** 008 T007 (US1 AS3, AS4; FR-005): `admin status` reports what needs attention and writes nothing. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { clubSettings, listCounts, statusReport, statusText, type BackupSeen } from './status.js';

const db = () => env.DB;
const NOW = Date.UTC(2027, 5, 10, 12) / 1000;
const DAY = 86_400;

/** Counts statements prepared and fails on anything that isn't a read. */
function readOnly(inner: D1Database): { db: D1Database; prepared: () => number } {
  let n = 0;
  const db = new Proxy(inner, {
    get(target, prop) {
      if (prop === 'prepare')
        return (sql: string) => {
          n++;
          if (!/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) throw new Error(`write attempted: ${sql}`);
          return target.prepare(sql);
        };
      if (prop === 'exec') return () => Promise.reject(new Error('exec attempted'));
      const v = Reflect.get(target, prop) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
  return { db, prepared: () => n };
}

async function contest(id: string, status: string, startsAt: number, endsAt: number) {
  await db()
    .prepare(
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES (?1, ?2, ?3, '{}', 'h', ?4, ?5, ?6, 0, 0)",
    )
    .bind(id, `Title ${id}`, status, startsAt, endsAt, endsAt + 7 * DAY)
    .run();
}

async function seedPending() {
  await contest('wae-2027', 'published', NOW - DAY, NOW + 100 * DAY); // overdue: should be open
  await contest('wae-2028', 'draft', NOW + 300 * DAY, NOW + 600 * DAY);
  await db().batch([
    db().prepare("INSERT INTO players (id, callsign, created_at, updated_at) VALUES (1, 'G4OED', 0, 0)"),
    db()
      .prepare("INSERT INTO alias_requests (player_id, callsign, status, requested_at) VALUES (1, 'G4OED/P', 'requested', ?1)")
      .bind(NOW - 60),
    db()
      .prepare(
        "INSERT INTO credentials (player_id, kind, verifier, created_at, created_by, expires_at) VALUES (1, 'recovery_code', 'v1', ?1, 'organiser:t', ?2)",
      )
      .bind(NOW - 60, NOW + DAY),
    db()
      .prepare(
        "INSERT INTO credentials (player_id, kind, verifier, created_at, created_by, expires_at) VALUES (1, 'recovery_code', 'v2', ?1, 'organiser:t', ?2)",
      )
      .bind(NOW - 9 * DAY, NOW - DAY),
    db()
      .prepare("INSERT INTO country_file_staging (id, marker, source_url, retrieved_at, stage) VALUES (1, 'VER20270601', 'u', ?1, 'diffed')")
      .bind(NOW - 3600),
    db()
      .prepare("INSERT INTO sync_runs (list, source, started_at, finished_at, status) VALUES ('members', 'sheet', ?1, ?2, 'held')")
      .bind(NOW - 7200, NOW - 7100),
    db()
      .prepare('INSERT INTO usage_daily (day, rows_written, uploads) VALUES (?1, 71000, 3)')
      .bind(new Date(NOW * 1000).toISOString().slice(0, 10)),
  ]);
}

describe('admin status', () => {
  beforeEach(seedPending);

  it('reports each fact and marks what needs action', async () => {
    const r = await statusReport(db(), NOW, [], 'local');
    expect(r.contests).toEqual([
      { id: 'wae-2027', title: 'Title wae-2027', status: 'published', next: { to: 'open', dueAt: '2027-06-09T12:00:00Z', overdue: true } },
      { id: 'wae-2028', title: 'Title wae-2028', status: 'draft', next: null },
    ]);
    expect(r.allowance).toEqual({ day: '2027-06-10', rowsWritten: 71000, limit: 100000, uploadsPausedAt: 70000, uploadsPaused: true });
    expect(r.countryFile).toEqual({
      version: null,
      appliedAt: null,
      ageDays: null,
      staged: { marker: 'VER20270601', retrievedAt: '2027-06-10T11:00:00Z', stage: 'diffed' },
    });
    expect(r.members).toEqual({ lastRun: { list: 'members', status: 'held', finishedAt: '2027-06-10T10:01:40Z' }, held: 1 });
    expect(r.aliasRequests).toBe(1);
    expect(r.recoveryCodesOutstanding).toBe(1);
    expect(r.lastBackup).toBeNull();
    const text = statusText(r, 'worked-all-test');
    for (const x of [
      /Action: wae-2027 should have become open/,
      /Action: uploads are paused/,
      /Action: a country file update \(VER20270601\) is staged/,
      /Action: 1 members sync held/,
      /Action: 1 alias request waiting/,
      /Action: no backup yet/,
    ])
      expect(text).toMatch(x);
  });

  it('counts re-scoring work', async () => {
    await db().batch([
      db().prepare("INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES ('wae-2027', 'country', '{}', 0)"),
      db().prepare(
        "INSERT INTO scoring_jobs (contest_id, player_id, cause, status, created_at, updated_at) VALUES ('wae-2027', 1, 'organiser', 'pending', 0, 0)",
      ),
    ]);
    expect((await statusReport(db(), NOW, [], 'local')).rescoring).toEqual({ requests: 1, jobs: 1 });
  });

  it('uses the newest backup of the chosen environment and flags one over 30 days old', async () => {
    const b = (createdAt: string, environment = 'local'): BackupSeen => ({ file: `x-${createdAt}.sql`, createdAt, environment, database: 'd' });
    const fresh = await statusReport(db(), NOW, [b('2027-05-01T00:00:00Z'), b('2027-06-08T12:00:00Z'), b('2027-06-10T00:00:00Z', 'remote')], 'local');
    expect(fresh.lastBackup).toEqual({ file: 'x-2027-06-08T12:00:00Z.sql', createdAt: '2027-06-08T12:00:00Z', ageDays: 2 });
    expect(fresh.needsAction.join()).not.toMatch(/backup/);
    const stale = await statusReport(db(), NOW, [b('2027-04-01T00:00:00Z')], 'local');
    expect(stale.needsAction).toContain('the last backup is older than 30 days (backup)');
  });

  it('works with nothing at all', async () => {
    await db().batch([
      db().prepare('DELETE FROM alias_requests'),
      db().prepare('DELETE FROM credentials'),
      db().prepare('DELETE FROM players'),
      db().prepare('DELETE FROM contests'),
    ]);
    const r = await statusReport(db(), NOW, [], 'local');
    expect(statusText(r, 'x')).toMatch(/Contests:\n {2}none registered/);
  });

  it('011: flags a published Bingo contest with no seed (BINGO_SEED_MISSING), and not once it has one', async () => {
    await db()
      .prepare(
        `INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at)
         VALUES ('bingo-x', 'Bingo', 'open', '{"bingo":{"size":5}}', 'h', 0, 1, 2, 0, 0), ('bingo-d', 'Draft', 'draft', '{"bingo":{"size":5}}', 'h', 0, 1, 2, 0, 0)`,
      )
      .run();
    const actions = async () => (await statusReport(db(), NOW, [], 'local')).needsAction.filter((a) => a.includes('BINGO_SEED_MISSING'));
    expect(await actions()).toEqual([
      'bingo-x is a Bingo contest with no seed (BINGO_SEED_MISSING), so no card can be drawn: register it again with --status open to create one',
    ]);
    await db()
      .prepare("INSERT INTO contest_seeds (contest_id, seed, members, fingerprint, created_at) VALUES ('bingo-x', ?1, '[]', ?2, 0)")
      .bind('a'.repeat(32), 'b'.repeat(64))
      .run();
    expect(await actions()).toEqual([]);
  });

  it('reads with at most 12 statements and writes nothing; --json is the same report', async () => {
    const before = await db().prepare('SELECT COUNT(*) AS n FROM audit_log').first();
    const ro = readOnly(db());
    const r = await statusReport(ro.db, NOW, [], 'local');
    expect(ro.prepared()).toBeLessThanOrEqual(12);
    expect(await db().prepare('SELECT COUNT(*) AS n FROM audit_log').first()).toEqual(before);
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });
});

describe('013 launch-check reads', () => {
  it('listCounts: entries open now, by list, and the invited clubs', async () => {
    const add = (list: string, value: string, grp: string, from: number, to: number | null) =>
      db()
        .prepare(
          `INSERT INTO list_periods (list, value, grp, valid_from, valid_to, opened_rev, closed_rev, opened_by) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, 'test')`,
        )
        .bind(list, value, grp, from, to, to === null ? null : 2)
        .run();
    await add('members', 'G0AAA', '', 0, null);
    await add('members', 'G0BBB', '', 0, null);
    await add('members', 'G0OLD', '', 0, NOW - DAY);
    await add('members', 'G0NEW', '', NOW + DAY, null);
    await add('invited', 'M0SWA', 'SWINDON', 0, null);
    await add('invited', 'M0AND', 'ANDOVER', 0, null);
    expect(await listCounts(readOnly(db()).db, NOW)).toEqual({ members: 2, invited: 2, invitedGroups: ['ANDOVER', 'SWINDON'] });
  });

  it('clubSettings: the name and registration mode, or null', async () => {
    expect(await clubSettings(readOnly(db()).db)).toEqual({ clubName: null, registrationMode: null });
    await db().prepare(`INSERT INTO settings (key, value_json, updated_at) VALUES ('club.name', '"Test ARC"', 0), ('registration.mode', '"lists"', 0)`).run();
    expect(await clubSettings(db())).toEqual({ clubName: 'Test ARC', registrationMode: 'lists' });
  });
});
