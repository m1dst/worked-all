/** 003 T015: the schema migrates and enforces its rules (data-model.md). */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

const db = () => env.DB;

describe('migration 0001_refdata', () => {
  it('creates every table and index', async () => {
    const rows = await db()
      .prepare(
        "SELECT type, name FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'",
      )
      .all<{ type: string; name: string }>();
    const tables = rows.results
      .filter((r) => r.type === 'table')
      .map((r) => r.name)
      .sort();
    expect(tables).toEqual(
      [
        'audit_log',
        'changelog_entries',
        'contest_refdata',
        'contest_refdata_applied',
        'country_file_refusals',
        'country_file_staging',
        'country_file_versions',
        'job_state',
        'list_overrides',
        'list_periods',
        'lists',
        'rescore_requests',
        'sync_runs',
        // 004 (migration 0002)
        'alias_requests',
        'contests',
        'credentials',
        'declaration_changes',
        'entries',
        'player_aliases',
        'players',
        'rate_limits',
        'registration_allowlist',
        'sessions',
        'settings',
        // 005 (migration 0003)
        'contact_exclusions',
        'contacts',
        'credits',
        'import_batches',
        'import_finishes',
        'imports',
        'rescore_scans',
        'scores',
        'scoring_jobs',
        'usage_daily',
        // 006 (migration 0004)
        'activity',
        'archive_rows',
        'archive_schemes',
        'archive_tables',
        'contest_versions',
        'public_cache',
        'rank_snapshots',
        'site_versions',
        // 007 (migration 0005)
        'adjustments',
        'award_results',
        'certificates',
        'result_revisions',
        'result_rows',
        // 008 (migration 0006)
        'contest_amendments',
        // 011 (migration 0007)
        'bingo_cards',
        'contest_seeds',
        // 015 (migration 0008)
        'scheduler_heartbeat',
        // 024 (migration 0010)
        'organiser_notices',
        'organisers',
        // 023 (migration 0011)
        'contest_secrets',
        // 025 (migration 0012)
        'contest_reruns',
        'rerun_entrants',
        // 026 (migration 0013)
        'fun_award_results',
        'fun_award_settings',
        // 027 (migration 0015)
        'avatar_notices',
        'avatars',
        // 029 (migration 0017)
        'wrapped_club',
        'wrapped_members',
        'wrapped_years',
        // 030 (migration 0018)
        'activity_weeks',
        'import_scheme_counts',
        'member_activity',
        // 033
        'soundtrack_chunks',
        // 031 (migration 0021)
        'newsletter_issues',
        // 032 (migration 0022)
        'qrz_links',
        'qrz_records',
        // 035 (migration 0023)
        'contact_downloads',
        // 040 (migration 0026)
        'account_notices',
        'player_identity',
      ].sort(),
    );
    const indexes = rows.results.filter((r) => r.type === 'index').map((r) => r.name);
    expect(indexes).toEqual(expect.arrayContaining(['list_periods_value', 'list_periods_open', 'list_periods_one_open', 'rescore_requests_pending']));
  });

  it('seeds the members and invited lists and every job', async () => {
    expect((await db().prepare('SELECT name, kind, revision FROM lists ORDER BY name').all()).results).toEqual([
      { name: 'invited', kind: 'managed', revision: 0 },
      { name: 'members', kind: 'synced', revision: 0 },
    ]);
    expect((await db().prepare('SELECT count(*) AS n FROM job_state').first<{ n: number }>())?.n).toBe(11);
  });

  it('rejects values outside each enumeration', async () => {
    const bad = [
      db().prepare("INSERT INTO country_file_refusals (at, reason, detail) VALUES (1, 'bored', 'x')"),
      db().prepare("INSERT INTO country_file_staging (id, marker, source_url, retrieved_at, stage) VALUES (1, 'VER20270101', 'u', 1, 'eaten')"),
      db().prepare("INSERT INTO lists (name, kind) VALUES ('x', 'shipped')"),
      db().prepare("INSERT INTO lists (name, kind) VALUES ('Bad Name', 'managed')"),
      db().prepare(
        "INSERT INTO list_overrides (list, value, action, effective_from, reason, author, created_at) VALUES ('members', 'G0ABC', 'maybe', 0, 'r', 'a', 0)",
      ),
      db().prepare(
        "INSERT INTO list_overrides (list, value, action, effective_from, reason, author, created_at) VALUES ('members', 'G0ABC', 'add', 0, '', 'a', 0)",
      ),
      db().prepare("INSERT INTO sync_runs (list, source, started_at, status) VALUES ('members', 's', 0, 'pending')"),
      db().prepare("INSERT INTO contest_refdata (contest_id, country_policy, uploads_close_at) VALUES ('c', 'sometimes', 0)"),
      db().prepare("INSERT INTO contest_refdata (contest_id, country_policy, uploads_close_at) VALUES ('c', 'pinned', 0)"),
      db().prepare("INSERT INTO contest_refdata (contest_id, membership_at, uploads_close_at) VALUES ('c', 'later', 0)"),
      db().prepare("INSERT INTO rescore_requests (contest_id, kind, detail_json, created_at) VALUES ('c', 'other', '{}', 0)"),
      db().prepare(
        "INSERT INTO country_file_versions (id, marker, source_url, retrieved_at, sha256, entity_count, prefix_count, exact_count, compiled_json) VALUES ('20270101', 'm', 'u', 0, 'h', 1, 1, 1, '{}')",
      ),
      db().prepare("INSERT INTO country_file_refusals (at, reason, detail) VALUES (1, 'not-newer', ?)").bind('x'.repeat(301)),
    ];
    for (const stmt of bad) await expect(stmt.run()).rejects.toThrow();
  });

  it('allows one staging row only', async () => {
    await db().prepare("INSERT INTO country_file_staging (id, marker, source_url, retrieved_at, stage) VALUES (1, 'VER20270101', 'u', 1, 'fetched')").run();
    await expect(
      db().prepare("INSERT INTO country_file_staging (id, marker, source_url, retrieved_at, stage) VALUES (2, 'VER20270102', 'u', 1, 'fetched')").run(),
    ).rejects.toThrow();
  });

  it('allows one open period per list, value and group, but closed history and other groups freely', async () => {
    const ins = (value: string, grp: string, to: number | null) =>
      db()
        .prepare('INSERT INTO list_periods (list, value, grp, valid_from, valid_to, opened_rev, closed_rev, opened_by) VALUES (?, ?, ?, 0, ?, 1, ?, ?)')
        .bind('invited', value, grp, to, to === null ? null : 2, 'test');
    await ins('G0ABC', 'SWINDON', 10).run();
    await ins('G0ABC', 'SWINDON', null).run();
    await ins('G0ABC', 'ANDOVER', null).run();
    await expect(ins('G0ABC', 'SWINDON', null).run()).rejects.toThrow();
  });

  it('keeps the audit log append-only', async () => {
    await db().prepare("INSERT INTO audit_log (at, actor, action, target) VALUES (1, 'system', 'country.check', 'country')").run();
    await expect(db().prepare('UPDATE audit_log SET actor = ?').bind('x').run()).rejects.toThrow(/append-only/);
    await expect(db().prepare('DELETE FROM audit_log').run()).rejects.toThrow(/append-only/);
  });
});
