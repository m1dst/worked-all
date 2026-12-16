/** 003 T065 (FR-033): the weekly prune never deletes versions a contest uses. */
import { describe, expect, it } from 'vitest';
import { pruneJob } from '../src/refdata/prune.js';
import { openContest, store } from './country-helpers.js';
import { DAY, JAN_15 } from './helpers.js';

const addVersion = async (id: string, retrievedAt: number, previousId: string | null = null) => {
  const s = store();
  await s.batch([
    s.insertVersionStmt({
      id,
      marker: `VER${id.replaceAll('-', '')}`,
      sourceUrl: 'u',
      retrievedAt,
      sha256: 'h',
      entityCount: 1,
      prefixCount: 1,
      exactCount: 0,
      compiledJson: '{}',
      summaryJson: '{"from":"x"}',
      previousId,
    }),
  ]);
};

describe('prune', () => {
  it('deletes old unused versions, never used, pinned or latest ones', async () => {
    const NOW = JAN_15 + 400 * DAY;
    await addVersion('2026-01-01', JAN_15 - 300 * DAY);
    await addVersion('2026-02-01', JAN_15 - 270 * DAY, '2026-01-01');
    await addVersion('2026-03-01', JAN_15 - 240 * DAY, '2026-02-01');
    await addVersion('2026-04-01', JAN_15 - 210 * DAY, '2026-03-01');
    await addVersion('2027-12-01', NOW - 10 * DAY, '2026-04-01');
    const s = store();
    // A contest that used 2026-02-01, and one pinned to 2026-03-01.
    await s.batch([
      s.upsertPolicyStmt({
        contestId: 'used',
        countryPolicy: 'follow',
        pinnedVersion: null,
        membershipAt: 'qso',
        listPolicies: {},
        uploadsCloseAt: 1,
        status: 'closed',
      }),
      s.appliedStmt({ contestId: 'used', kind: 'country', name: 'country', version: '2026-02-01', appliedAt: 1 }),
    ]);
    await s.batch([
      s.upsertPolicyStmt({
        contestId: 'pinned',
        countryPolicy: 'pinned',
        pinnedVersion: '2026-03-01',
        membershipAt: 'qso',
        listPolicies: {},
        uploadsCloseAt: 1,
        status: 'draft',
      }),
    ]);
    const r = await pruneJob({ store: s, now: NOW });
    expect(r.counts.versions).toBe(2);
    expect((await s.listVersions()).map((v) => v.id)).toEqual(['2026-02-01', '2026-03-01', '2027-12-01']);
    // A kept version whose predecessor was pruned keeps its summary.
    expect(await s.getVersion('2027-12-01')).toMatchObject({ previousId: null, summaryJson: '{"from":"x"}' });
  });

  it('keeps recent versions even when unused', async () => {
    await addVersion('2027-01-01', JAN_15 - 100 * DAY);
    await addVersion('2027-01-15', JAN_15);
    await pruneJob({ store: store(), now: JAN_15 });
    expect((await store().listVersions()).map((v) => v.id)).toEqual(['2027-01-01', '2027-01-15']);
  });

  it('deletes rescore requests done more than 90 days ago, and staging stuck for a week', async () => {
    await openContest('wae', JAN_15);
    const s = store();
    await s.batch([
      s.rescoreStmt({ contestId: 'wae', kind: 'list', detail: {}, createdAt: JAN_15 }),
      s.rescoreStmt({ contestId: 'wae', kind: 'list', detail: {}, createdAt: JAN_15 }),
      s.rescoreStmt({ contestId: 'wae', kind: 'list', detail: {}, createdAt: JAN_15 }),
      s.putStagingStmt({
        marker: 'VER20270101',
        sourceUrl: 'u',
        retrievedAt: JAN_15,
        etag: null,
        lastModified: null,
        rawText: 'x',
        sha256: null,
        stage: 'fetched',
        versionId: null,
        cursor: null,
      }),
    ]);
    const [a, b] = await s.rescoreRequests();
    await s.batch([s.markRescoreDoneStmt(a!.id, JAN_15), s.markRescoreDoneStmt(b!.id, JAN_15 + 95 * DAY)]);
    await pruneJob({ store: s, now: JAN_15 + 100 * DAY });
    expect((await s.rescoreRequests()).map((r) => r.doneAt)).toEqual([JAN_15 + 95 * DAY, null]);
    expect(await s.getStaging()).toBeNull();
  });
});

describe('prune: sign-in leftovers (004 T080, FR-034)', () => {
  it('deletes long-ended sessions and old rate-limit windows, and revokes expired recovery codes', async () => {
    const NOW = JAN_15 + 30 * DAY;
    const s = store();
    const db = s.db;
    await db.prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (1, 'G4OED', 'active', 0, 0)").run();
    await db.batch([
      db.prepare('INSERT INTO sessions (player_id, token_hash, created_at, expires_at, last_seen_at) VALUES (1, ?1, 0, ?2, 0)').bind('a', NOW - 8 * DAY), // expired long ago
      db
        .prepare('INSERT INTO sessions (player_id, token_hash, created_at, expires_at, last_seen_at, revoked_at) VALUES (1, ?1, 0, ?2, 0, ?3)')
        .bind('b', NOW + DAY, NOW - 8 * DAY), // revoked long ago
      db.prepare('INSERT INTO sessions (player_id, token_hash, created_at, expires_at, last_seen_at) VALUES (1, ?1, 0, ?2, 0)').bind('c', NOW - DAY), // expired recently: kept
      db.prepare('INSERT INTO sessions (player_id, token_hash, created_at, expires_at, last_seen_at) VALUES (1, ?1, 0, ?2, 0)').bind('d', NOW + DAY), // live
      db.prepare('INSERT INTO rate_limits (bucket, window_start, count) VALUES (?1, ?2, 3)').bind('login-fail-call:G4OED', NOW - 2 * DAY),
      db.prepare('INSERT INTO rate_limits (bucket, window_start, count) VALUES (?1, ?2, 3)').bind('login-fail-ip:abc', NOW - 3600),
      db
        .prepare(
          "INSERT INTO credentials (player_id, kind, verifier, created_at, created_by, expires_at) VALUES (1, 'recovery_code', 'sha256:x', 0, 'organiser', ?1)",
        )
        .bind(NOW - 1),
      db
        .prepare(
          "INSERT INTO credentials (player_id, kind, verifier, created_at, created_by, expires_at) VALUES (1, 'recovery_code', 'sha256:y', 0, 'organiser', ?1)",
        )
        .bind(NOW + DAY),
      // 035: a contact download started 31 days ago goes, one started 29 days ago stays.
      db.prepare('INSERT INTO contact_downloads (id, player_id, as_of, started_at, expires_at) VALUES (?1, 1, ?2, ?2, ?2)').bind('old', NOW - 31 * DAY),
      db.prepare('INSERT INTO contact_downloads (id, player_id, as_of, started_at, expires_at) VALUES (?1, 1, ?2, ?2, ?2)').bind('new', NOW - 29 * DAY),
    ]);
    const r = await pruneJob({ store: s, now: NOW });
    expect(r.counts).toMatchObject({ sessions: 2, rateLimits: 1, recoveryCodes: 1, contactDownloads: 1 });
    expect((await db.prepare('SELECT id FROM contact_downloads').all()).results).toEqual([{ id: 'new' }]);
    expect((await db.prepare('SELECT token_hash FROM sessions ORDER BY token_hash').all()).results).toEqual([{ token_hash: 'c' }, { token_hash: 'd' }]);
    expect((await db.prepare('SELECT bucket FROM rate_limits').all()).results).toEqual([{ bucket: 'login-fail-ip:abc' }]);
    expect((await db.prepare('SELECT verifier, revoked_at FROM credentials ORDER BY verifier').all()).results).toEqual([
      { verifier: 'sha256:x', revoked_at: NOW },
      { verifier: 'sha256:y', revoked_at: null },
    ]);
  });
  it('030: deletes staging rows of uploads abandoned more than 2 days ago, never a recent or completed one', async () => {
    const NOW = JAN_15 + 30 * DAY;
    const db = store().db;
    await db.prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (1, 'G4OED', 'active', 0, 0)").run();
    const imp = (id: string, status: string, at: number) =>
      db
        .prepare(
          "INSERT INTO imports (id, player_id, client_token, mode, status, batch_count, created_at, updated_at) VALUES (?1, 1, ?1, 'merge', ?2, 2, ?3, ?3)",
        )
        .bind(id, status, at);
    const stage = (id: string) => db.prepare("INSERT INTO import_scheme_counts (import_id, contest_id, accepted) VALUES (?1, 'wae', 1)").bind(id);
    await db.batch([
      imp('abandoned', 'receiving', NOW - 3 * DAY),
      imp('recent', 'receiving', NOW - DAY),
      imp('done', 'completed', NOW - 3 * DAY),
      stage('abandoned'),
      stage('recent'),
      stage('done'),
    ]);
    await pruneJob({ store: store(), now: NOW });
    expect((await db.prepare('SELECT import_id FROM import_scheme_counts ORDER BY import_id').all()).results).toEqual([
      { import_id: 'done' },
      { import_id: 'recent' },
    ]);
  });
});
