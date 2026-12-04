/**
 * 015 T018, T024, T025 (US1, US3, US4): the season watch against a real local database migrated with
 * Wrangler, and a fake GitHub. Synthetic rows only; the database lives in a temporary folder.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openD1, wranglerRunner } from '@sdarc/radio-kit/ops';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { StatusAction } from '../admin/status.js';
import { fakeTracker, type FakeTracker } from './fake-tracker.js';
import { readCodes } from './notice.js';
import { EVERY_ACTION } from './render.node.test.js';
import { parseWatchArgs, runWatch, type WatchDeps, type WatchOptions } from './run.js';

const CONFIG = 'apps/worker/wrangler.test.jsonc';
const DB = 'worked-all-test';
const root = mkdtempSync(join(tmpdir(), 'wa-watch-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const DAY = 86_400;
const T0 = Date.UTC(2027, 2, 14, 6) / 1000;
const CHECK: WatchOptions = { summary: false, print: false, local: false, ci: false, json: false };
let persistTo = '';

async function migrated(name: string): Promise<string> {
  const dir = join(root, name);
  const r = await wranglerRunner(['d1', 'migrations', 'apply', DB, '--local', '--persist-to', dir, '-c', CONFIG]);
  if (r.code !== 0) throw new Error(r.stderr || r.stdout);
  return join(dir, 'v3');
}
const open = (p = persistTo) => openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo: p });
async function sql(...stmts: [string, ...unknown[]][]) {
  const { db, dispose } = await open();
  try {
    await db.batch(stmts.map(([q, ...v]) => db.prepare(q).bind(...v)));
  } finally {
    await dispose();
  }
}

/** Clears the problems the tests create. */
const clear = () => sql(['DELETE FROM country_file_staging'], ['DELETE FROM usage_daily'], ['DELETE FROM sync_runs']);

/** A healthy site at time t: beating, a country file, a recent backup. */
async function healthy(t: number) {
  await sql(
    ['INSERT INTO scheduler_heartbeat (id, at) VALUES (1, ?1) ON CONFLICT (id) DO UPDATE SET at = excluded.at', t - 300],
    [
      "INSERT OR IGNORE INTO country_file_versions (id, marker, source_url, retrieved_at, sha256, entity_count, prefix_count, exact_count, compiled_json) VALUES ('2027-03-01', 'VER20270301', 'u', ?1, 'h', 1, 1, 1, '{}')",
      t - 13 * DAY,
    ],
    ["INSERT INTO audit_log (at, actor, action, target, detail_json) VALUES (?1, 'organiser:t', 'backup.taken', 'db', '{}')", t - DAY],
  );
}

let gh: FakeTracker;
let out: string[];
const deps = (now: number, over: Partial<WatchDeps> = {}): WatchDeps => ({
  open: () => open(),
  tracker: gh,
  now,
  environment: 'remote',
  backups: async () => [],
  out: (l) => void out.push(l),
  ...over,
});
const openIssues = () => gh.issues.filter((i) => i.state === 'open');

beforeAll(async () => {
  persistTo = await migrated('site');
}, 180_000);
beforeEach(async () => {
  gh = fakeTracker();
  out = [];
  await clear();
});

describe('the daily check (US1)', () => {
  it('opens once, stays quiet while unchanged, comments on a new problem, and closes when resolved', async () => {
    await healthy(T0);
    // 1. Nothing wrong: no issue.
    expect((await runWatch(CHECK, deps(T0))).code).toBe(0);
    expect(gh.issues).toEqual([]);
    expect(out.at(-1)).toBe('Season watch: nothing needs you (no notice open)');

    // 2. A country file waiting: one issue.
    await healthy(T0 + DAY);
    await sql(["INSERT INTO country_file_staging (id, marker, source_url, retrieved_at, stage) VALUES (1, 'VER20270310', 'u', ?1, 'diffed')", T0]);
    await runWatch(CHECK, deps(T0 + DAY));
    expect(openIssues()).toHaveLength(1);
    expect(readCodes(gh.issues[0]!.body)).toEqual(['country-staged:VER20270310']);
    expect(gh.issues[0]!.title).toBe('Season watch: 1 thing needs you');
    expect(gh.issues[0]!.body).toContain('`npm run admin -- country versions --env remote`');

    // 3. The next day, unchanged: no comment and no new issue (an edit at most).
    await healthy(T0 + 2 * DAY);
    gh.calls.length = 0;
    await runWatch(CHECK, deps(T0 + 2 * DAY));
    expect(gh.calls.filter((c) => c !== 'findOpen' && c !== 'edit')).toEqual([]);
    expect(gh.issues[0]!.comments).toEqual([]);

    // 4. Uploads paused too: one comment naming only that.
    await healthy(T0 + 3 * DAY);
    await sql(['INSERT INTO usage_daily (day, rows_written, uploads) VALUES (?1, 75000, 9)', new Date((T0 + 3 * DAY) * 1000).toISOString().slice(0, 10)]);
    await runWatch(CHECK, deps(T0 + 3 * DAY));
    expect(gh.issues[0]!.comments).toHaveLength(1);
    expect(gh.issues[0]!.comments[0]).toMatch(/^New: 1 more thing needs you/);
    expect(gh.issues[0]!.comments[0]).toContain('uploads are paused');
    expect(gh.issues[0]!.comments[0]).not.toContain('country file');
    expect(readCodes(gh.issues[0]!.body)).toEqual(['country-staged:VER20270310', 'uploads-paused']);

    // 5. Both resolved: "Resolved", and closed.
    await clear();
    await healthy(T0 + 4 * DAY);
    expect((await runWatch(CHECK, deps(T0 + 4 * DAY))).code).toBe(0);
    expect(gh.issues[0]!.state).toBe('closed');
    expect(gh.issues[0]!.comments.at(-1)).toMatch(/^Resolved: nothing needs you as of 18 March 2027/);
    expect(out.at(-1)).toBe('Season watch: nothing needs you (notice #1: closed)');
  }, 120_000);

  it('a notice closed by hand while the problem remains: the next check opens a new one', async () => {
    await healthy(T0);
    await sql(["INSERT INTO sync_runs (list, source, started_at, finished_at, status) VALUES ('members', 'sheet', ?1, ?1, 'held')", T0 - 60]);
    await runWatch(CHECK, deps(T0));
    gh.issues[0]!.state = 'closed';
    await runWatch(CHECK, deps(T0 + DAY));
    expect(openIssues().map((i) => i.number)).toEqual([2]);
    await sql(['DELETE FROM sync_runs']);
  }, 60_000);

  it('every action code becomes a notice that passes the scan and names its command (SC-001)', async () => {
    for (const a of EVERY_ACTION) {
      gh = fakeTracker();
      const r = await runWatchWith([a]);
      expect(r.code, a.code).toBe(0);
      expect(r.result.mode === 'check' && r.result.plan.kind, a.code).toBe('open');
      expect(gh.issues[0]!.body, a.code).toContain(a.command || 'Nothing to do');
    }
  });

  it('reads through a guard: the watch cannot write to the site (FR-011)', async () => {
    await healthy(T0);
    let seen: D1Database | null = null;
    await runWatch(CHECK, deps(T0, { onOpen: (db) => (seen = db) }));
    expect(() => seen!.prepare('DELETE FROM contests')).toThrow(/write attempted/);
  });

  it('an unreadable site: a site-unreadable notice and exit 1', async () => {
    const r = await runWatch(CHECK, deps(T0, { open: () => Promise.reject(new Error('Authentication error for https://api.cloudflare.com/x')) }));
    expect(r.code).toBe(1);
    expect(readCodes(gh.issues[0]!.body)).toEqual(['site-unreadable']);
    expect(gh.issues[0]!.body).toContain("The watch couldn't read the site: Authentication error for <url>");
    // A database without migration 0008 is unreadable too.
    gh = fakeTracker();
    const bare = await migratedWithout0008();
    expect((await runWatch(CHECK, deps(T0, { open: () => open(bare) }))).code).toBe(1);
    expect(gh.issues[0]!.body).toContain('missing migration 0008_watch');
  }, 120_000);

  it('text that looks like personal data is withheld: the fixed notice is sent instead, exit 3', async () => {
    const r = await runWatchWith([{ code: 'bingo-seed:x', text: 'a contest named after G4ABC', command: '' }]);
    expect(r.code).toBe(3);
    expect(readCodes(gh.issues[0]!.body)).toEqual(['watch-withheld']);
    expect(JSON.stringify(gh.issues)).not.toContain('G4ABC');
  });

  it('GitHub refusing: exit 4; a failed keepalive is only a warning', async () => {
    await healthy(T0);
    await sql(["INSERT INTO alias_requests (player_id, callsign, status, requested_at) VALUES (1, 'G4OED/P', 'requested', 0)"]).catch(() => undefined);
    gh.failNext = 'create';
    const r = await runWatchWith([EVERY_ACTION[8]!]);
    expect(r.code).toBe(4);
    expect(out.at(-1)).toMatch(/GitHub refused create: HTTP 403\. Check the workflow's permissions/);
    gh = fakeTracker();
    gh.failNext = 'keepalive';
    out = [];
    expect((await runWatch(CHECK, deps(T0, { keepalive: true }))).code).toBe(0);
    expect(out.join('\n')).toMatch(/! couldn't keep the schedule alive/);
  });
});

describe('the weekly summary (US3)', () => {
  it("creates the year's summary issue once, then adds one comment a week; counts only", async () => {
    await healthy(T0);
    const S = { ...CHECK, summary: true };
    expect((await runWatch(S, deps(T0))).code).toBe(0);
    expect((await runWatch(S, deps(T0 + 7 * DAY))).code).toBe(0);
    expect(gh.issues.map((i) => [i.title, i.comments.length])).toEqual([['Season summary 2027', 2]]);
    expect(gh.issues[0]!.comments[0]).toMatch(/Site: country file VER20270301 \(13 days old\) · last backup \d+ days? ago/);
    expect(gh.issues[0]!.comments[0]).not.toMatch(/@|G\dTST/);
  });

  it('a summary that fails the scan becomes the fixed "withheld" comment', async () => {
    await healthy(T0);
    await sql([
      "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES ('mem', 'In memory of G4ABC', 'open', '{}', 'h', ?1, ?2, ?2, 0, 0)",
      T0 - DAY,
      T0 + 100 * DAY,
    ]);
    const r = await runWatch({ ...CHECK, summary: true }, deps(T0));
    expect(r.code).toBe(3);
    expect(gh.issues[0]!.comments).toEqual([expect.stringMatching(/^This week's summary was withheld/)]);
    await sql(["DELETE FROM contests WHERE id = 'mem'"]);
  });
});

describe('print only (US4)', () => {
  it('prints the same notice and sends nothing, with no tracker at all', async () => {
    await healthy(T0);
    await sql(["INSERT INTO sync_runs (list, source, started_at, finished_at, status) VALUES ('members', 'sheet', ?1, ?1, 'held')", T0 - 60]);
    const r = await runWatch({ ...CHECK, print: true }, deps(T0, { tracker: null }));
    expect(r.code).toBe(0);
    expect(out.join('\n')).toContain('Season watch: 1 thing needs you');
    expect(out.join('\n')).toContain('members-held');
    expect(out.at(-1)).toMatch(/^Season watch: 1 thing needs you \(print only: nothing sent\)\n- members-held: /);
    await sql(['DELETE FROM sync_runs']);
    out = [];
    await runWatch({ ...CHECK, print: true, summary: true }, deps(T0, { tracker: null }));
    expect(out.join('\n')).toMatch(/^### Week to 14 March 2027/);
  });

  it('parses its options, refusing unknown ones and --local with --ci', () => {
    expect(parseWatchArgs(['--summary', '--print'])).toMatchObject({ summary: true, print: true, ci: false });
    expect(() => parseWatchArgs(['--nope', 'x'])).toThrow(/usage: npm run watch/);
    expect(() => parseWatchArgs(['extra'])).toThrow(/usage: npm run watch/);
    expect(() => parseWatchArgs(['--local', '--ci'])).toThrow(/can't be used together/);
    expect(parseWatchArgs(['--local', '--config', 'c.jsonc', '--persist-to', 'state'])).toMatchObject({ local: true, config: 'c.jsonc', persistTo: 'state' });
    expect(() => parseWatchArgs(['--ci', '--config', 'c.jsonc'])).toThrow(/go with --local/);
  });
});

/** Runs the check with `actions` standing in for status's (an injected database is still read). */
async function runWatchWith(actions: StatusAction[]) {
  await healthy(T0);
  const { runWatch: run } = await import('./run.js');
  const status = await import('../admin/status.js');
  const real = status.statusReport;
  const spy = await import('vitest').then((v) => v.vi.spyOn(status, 'statusReport'));
  spy.mockImplementation(async (...a: Parameters<typeof real>) => ({ ...(await real(...a)), actions, needsAction: actions.map((x) => x.text) }));
  try {
    return await run(CHECK, deps(T0));
  } finally {
    spy.mockRestore();
  }
}

async function migratedWithout0008(): Promise<string> {
  const dir = join(root, 'bare');
  const p = await migrated('bare');
  const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo: p });
  try {
    await db.prepare('DROP TABLE scheduler_heartbeat').run();
  } finally {
    await dispose();
  }
  void dir;
  return p;
}
