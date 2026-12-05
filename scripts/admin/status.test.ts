/** 008 T007 (US1 AS3, AS4; FR-005): `admin status` reports what needs attention and writes nothing. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { utcText } from '../../apps/worker/src/lifecycle/transitions.js';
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
    expect(fresh.lastBackup).toEqual({ file: 'x-2027-06-08T12:00:00Z.sql', createdAt: '2027-06-08T12:00:00Z', ageDays: 2, source: 'file' });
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

  it('reads with at most 15 statements and writes nothing; --json is the same report', async () => {
    const before = await db().prepare('SELECT COUNT(*) AS n FROM audit_log').first();
    const ro = readOnly(db());
    const r = await statusReport(ro.db, NOW, [], 'local');
    expect(ro.prepared()).toBeLessThanOrEqual(15);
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

describe('015 action codes, stopped and failing jobs, backups seen in the audit log', () => {
  const codes = async (environment: 'local' | 'remote' = 'local', backups: BackupSeen[] = []) =>
    (await statusReport(db(), NOW, backups, environment)).actions.map((a) => a.code);
  const beat = (at: number) =>
    db().prepare('INSERT INTO scheduler_heartbeat (id, at) VALUES (1, ?1) ON CONFLICT (id) DO UPDATE SET at = excluded.at').bind(at).run();
  const fail = (job: string, failures: number, reason = 'fetch failed (<url>)') =>
    db()
      .prepare("UPDATE job_state SET failures = ?2, last_status = 'error', last_reason = ?3, last_run_at = ?4 WHERE job = ?1")
      .bind(job, failures, reason, NOW - 600)
      .run();

  it('gives every existing action a stable code, text and command; needsAction is the texts', async () => {
    await seedPending();
    await beat(NOW - 60);
    const r = await statusReport(db(), NOW, [], 'remote');
    expect(r.needsAction).toEqual(r.actions.map((a) => a.text));
    const byCode = Object.fromEntries(r.actions.map((a) => [a.code, a]));
    expect(Object.keys(byCode).sort()).toEqual(
      [
        'aliases-waiting',
        'backup-none',
        'contest-overdue:wae-2027:open',
        'country-none',
        'country-staged:VER20270601',
        'members-held',
        'uploads-paused',
      ].sort(),
    );
    expect(byCode['contest-overdue:wae-2027:open']!.command).toBe('npm run admin -- results advance wae-2027 --env remote');
    expect(byCode['country-staged:VER20270601']!.command).toBe('npm run admin -- country versions --env remote');
    expect(byCode['country-none']!.command).toBe('npm run refdata -- country check --env remote');
    expect(byCode['members-held']!.command).toBe('npm run admin -- members confirm <run> --env remote');
    expect(byCode['aliases-waiting']!.command).toBe('npm run admin -- aliases pending --env remote');
    expect(byCode['backup-none']!.command).toBe('npm run admin -- backup --env remote --encrypt');
    expect(byCode['uploads-paused']!.command).toBe('');
    for (const a of r.actions) expect(a.code).toMatch(/^[a-z0-9:-]+$|^country-staged:[A-Z0-9]+$/);
    // Locally the commands carry no --env.
    const local = await statusReport(db(), NOW, [], 'local');
    expect(local.actions.find((a) => a.code === 'aliases-waiting')!.command).toBe('npm run admin -- aliases pending');
  });

  it('codes carry no counts: two alias requests and three give the same code', async () => {
    await seedPending();
    const before = (await codes()).filter((c) => c.startsWith('aliases'));
    await db().prepare("INSERT INTO alias_requests (player_id, callsign, status, requested_at) VALUES (1, 'G4OED/M', 'requested', 0)").run();
    await db().prepare("INSERT INTO alias_requests (player_id, callsign, status, requested_at) VALUES (1, 'G4OED/A', 'requested', 0)").run();
    expect((await codes()).filter((c) => c.startsWith('aliases'))).toEqual(before);
  });

  it('jobs-stopped: none at 59 minutes, reported at 61 minutes and when never run remotely', async () => {
    await beat(NOW - 59 * 60);
    expect(await codes()).not.toContain('jobs-stopped');
    await beat(NOW - 61 * 60);
    const r = await statusReport(db(), NOW, [], 'remote');
    const a = r.actions.find((x) => x.code === 'jobs-stopped')!;
    expect(a.text).toBe(`scheduled jobs have not run since ${utcText(NOW - 61 * 60)}`);
    expect(a.command).toBe('npm run doctor');
    expect(r.scheduler).toEqual({ lastRunAt: '2027-06-10T10:59:00Z', stopped: true });
    await db().prepare('DELETE FROM scheduler_heartbeat').run();
    expect((await statusReport(db(), NOW, [], 'remote')).actions.find((x) => x.code === 'jobs-stopped')!.text).toBe('scheduled jobs have never run');
    // A local development database has no cron: "never" isn't an action there.
    expect(await codes('local')).not.toContain('jobs-stopped');
  });

  it('job-failing: none at 2 failures, reported at 3 with the scrubbed reason, gone after a success', async () => {
    await beat(NOW - 60);
    await fail('members-sync', 2);
    expect(await codes()).not.toContain('job-failing:members-sync');
    await fail('members-sync', 3);
    const r = await statusReport(db(), NOW, [], 'remote');
    const a = r.actions.find((x) => x.code === 'job-failing:members-sync')!;
    expect(a.text).toBe('members-sync has failed 3 runs in a row: fetch failed (<url>)');
    expect(a.command).toBe('npm run refdata -- status --env remote');
    expect(r.jobs.find((j) => j.job === 'members-sync')).toMatchObject({ failures: 3, failing: true, lastStatus: 'error' });
    await fail('country-check', 4);
    expect((await statusReport(db(), NOW, [], 'local')).actions.find((x) => x.code === 'job-failing:country-check')!.command).toBe(
      'npm run refdata -- country check',
    );
    await fail('prune', 5);
    expect((await statusReport(db(), NOW, [], 'local')).actions.find((x) => x.code === 'job-failing:prune')!.command).toBe('npm run doctor');
    await db().prepare("UPDATE job_state SET failures = 0, last_status = 'applied' WHERE job = 'members-sync'").run();
    expect(await codes()).not.toContain('job-failing:members-sync');
    expect(statusText(r, 'x')).toMatch(/Scheduled jobs: last ran 2027-06-10T11:59:00Z; failing: members-sync \(3\)/);
  });

  it('takes the last backup from the audit log when no manifest is on disk, and the newer of the two', async () => {
    const taken = (at: number) =>
      db()
        .prepare(
          "INSERT INTO audit_log (at, actor, action, target, detail_json) VALUES (?1, 'organiser:t', 'backup.taken', 'worked-all-db', '{\"encrypted\":true}')",
        )
        .bind(at)
        .run();
    await taken(NOW - 3 * DAY);
    const r = await statusReport(db(), NOW, [], 'remote');
    expect(r.lastBackup).toEqual({ file: '(recorded in the audit log)', createdAt: '2027-06-07T12:00:00Z', ageDays: 3, source: 'audit' });
    expect(r.actions.map((a) => a.code)).not.toContain('backup-none');
    const manifest: BackupSeen = { file: 'b.sql', createdAt: '2027-06-09T12:00:00Z', environment: 'remote', database: 'd' };
    expect((await statusReport(db(), NOW, [manifest], 'remote')).lastBackup).toMatchObject({ file: 'b.sql', ageDays: 1, source: 'file' });
    await taken(NOW - 40 * DAY - 3 * DAY); // older entries don't matter: the newest wins
    const old: BackupSeen = { ...manifest, createdAt: '2027-04-01T00:00:00Z' };
    expect((await statusReport(db(), NOW, [old], 'remote')).lastBackup).toMatchObject({ source: 'audit', ageDays: 3 });
  });
});

describe('023: secret bonuses in the status report', () => {
  it('flags undrawn, missing and tampered secrets, shows each period, and never the rules', async () => {
    const { committedContest, secretsFile } = await import('../../apps/worker/test/secrets-helpers.js');
    const { registerContest } = await import('../../apps/worker/test/client.js');
    const contest = await committedContest();
    await registerContest({ ...contest, id: 'undrawn', secretBonuses: { multipliers: [2], commitments: [] } }, 'draft');
    await registerContest(contest, 'draft', undefined, secretsFile());
    const report = async () => statusReport(db(), NOW, [], 'local');
    const codes = async () => (await report()).needsAction.filter((a) => /SECRETS_/.test(a));

    expect(await codes()).toEqual(["undrawn's secret bonuses haven't been drawn yet (SECRETS_NOT_DRAWN); it can't be published until they are"]);
    const r = await report();
    expect(r.contests.find((c) => c.id === 'secret-test')!.secretBonuses).toEqual([
      { scope: 'jan', stored: true, matches: true, revealsAt: '2027-03-05T00:00:00Z' },
      { scope: 'feb', stored: true, matches: true, revealsAt: '2027-03-05T00:00:00Z' },
    ]);
    const text = statusText(r, 'local');
    expect(text).toContain('secret bonuses jan      stored ✓  fingerprint ✓  revealed 2027-03-05T00:00:00Z');
    expect(text).not.toMatch(/Friday at five|Nine o|Valentine/);

    // A direct edit of a rule that keeps the fingerprint passes the 0010 triggers, but not this check.
    await db().prepare("UPDATE contest_secrets SET rules_json = '[]' WHERE scope = 'feb'").run();
    await db().prepare("DELETE FROM contest_secrets WHERE scope = 'jan'").run();
    expect((await codes()).sort()).toEqual(
      [
        "undrawn's secret bonuses haven't been drawn yet (SECRETS_NOT_DRAWN); it can't be published until they are",
        'secret-test commits to secret bonuses for jan, but none are stored (SECRETS_MISSING)',
        "secret-test's stored secret bonuses for feb don't match their published fingerprint (SECRETS_MISMATCH)",
      ].sort(),
    );
  });
});
