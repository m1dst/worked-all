/**
 * `npm run doctor -- [--local] [--json]` (009 US4; research R7): read-only diagnostics. Each line
 * is ✓ (fine), ! (advice) or ✗ (fails, with the command that fixes it); any ✗ gives exit 1.
 * `--local` makes no Cloudflare request. Secret values are never read: only `secret list`.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { d1Info, databaseOwnerProblem, findD1, pendingMigrations, scanFiles, secretNames, trackedFiles, whoami } from '@sdarc/radio-kit/ops';
import { parseArgs } from '../admin/args.js';
import { accountEnv, nodeVersionOk, UsageError, type OpsContext } from './common.js';
import { readManifest, type Manifest } from './installation.js';
import { databaseNameFor, FIRST_MIGRATION, LOCAL_DB_ID, PRODUCTION_CONFIG, renderConfig } from './product.js';
import { PORTABILITY } from './rules.js';
import { SCORING_READS_PER_DAY, SCORING_ROWS_PER_DAY } from '../../apps/worker/src/scoring/limits.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { flaglessEntities } from '../../apps/worker/src/refdata/flag-coverage.js';

export type Status = 'ok' | 'advice' | 'fail';
export interface Check {
  section: 'Toolchain' | 'Local' | 'Cloudflare' | 'Site' | 'Free plan';
  name: string;
  status: Status;
  detail: string;
  fix?: string;
  /** 039: the Scoring runner line's facts, for `--json` (contracts/ops.md). */
  runner?: RunnerFacts;
}

export const DOCTOR_BOOLEANS = ['local', 'json'] as const;
/** Free plan: rows written a day, and the size of one D1 database. */
export const FREE_ROWS_WRITTEN = 100_000;
export const FREE_DB_BYTES = 500 * 1024 * 1024;
const DOCTOR_CONFIG = 'wrangler.doctor.generated.jsonc';
const OPTIONAL_SECRETS = ['TURNSTILE_SECRET_KEY', 'MEMBERS_CSV_URL', 'INVITED_CSV_URLS', 'QRZ_KEY_SECRET'];
const MARK: Record<Status, string> = { ok: '✓', advice: '!', fail: '✗' };

export async function doctor(c: OpsContext, argv: readonly string[]): Promise<number> {
  let local: boolean;
  let json: boolean;
  try {
    const a = parseArgs(argv, DOCTOR_BOOLEANS);
    if (a.positional.length || [...a.flags.keys()].some((k) => !DOCTOR_BOOLEANS.includes(k as 'local')))
      throw new UsageError('usage: npm run doctor -- [--local] [--json]');
    local = a.has('local');
    json = a.has('json');
  } catch (e) {
    if (e instanceof UsageError) {
      c.out(`✗ ${e.message}`);
      return 2;
    }
    throw e;
  }
  const checks: Check[] = [];
  const add = (x: Check) => void checks.push(x);
  await toolchain(c, add);
  if (c.kitPresent()) {
    await localChecks(c, add);
    if (!local) await accountChecks(c, add);
  }
  if (json) c.out(JSON.stringify({ checks }, null, 2));
  else {
    let section = '';
    for (const x of checks) {
      if (x.section !== section) c.out(`${section ? '\n' : ''}${(section = x.section)}`);
      c.out(`  ${MARK[x.status]} ${x.name}: ${x.detail}`);
      if (x.fix && x.status !== 'ok') c.out(`      fix: ${x.fix}`);
    }
    const fails = checks.filter((x) => x.status === 'fail').length;
    c.out(`\n${fails ? `${fails} problem(s) found.` : 'No problems found.'}${local ? ' (--local: Cloudflare not checked)' : ''}`);
  }
  return checks.some((x) => x.status === 'fail') ? 1 : 0;
}

async function toolchain(c: OpsContext, add: (x: Check) => void): Promise<void> {
  const s = 'Toolchain';
  add(
    nodeVersionOk(c.nodeVersion)
      ? { section: s, name: 'Node', status: 'ok', detail: c.nodeVersion }
      : { section: s, name: 'Node', status: 'fail', detail: `${c.nodeVersion} is too old`, fix: 'install Node 22.12 or newer (see .nvmrc)' },
  );
  if (!c.kitPresent()) {
    add({ section: s, name: 'radio-kit', status: 'fail', detail: "isn't installed", fix: 'see docs/INSTALL.md#radio-kit-access, then npm ci' });
    return;
  }
  add({ section: s, name: 'radio-kit', status: 'ok', detail: 'installed' });
  const v = await c.run(['--version']);
  add(
    v.code === 0
      ? { section: s, name: 'Wrangler', status: 'ok', detail: v.stdout.trim().split('\n').at(-1) ?? '' }
      : { section: s, name: 'Wrangler', status: 'fail', detail: 'not working', fix: 'npm ci' },
  );
  add(
    c.gitPresent()
      ? { section: s, name: 'git', status: 'ok', detail: 'found' }
      : { section: s, name: 'git', status: 'advice', detail: 'not found; needed to pull updates', fix: 'install git' },
  );
}

async function localChecks(c: OpsContext, add: (x: Check) => void): Promise<void> {
  const s = 'Local';
  try {
    renderConfig({
      environment: 'development',
      workerName: 'worked-all-dev',
      installationId: 'worked-all-dev',
      databaseId: LOCAL_DB_ID,
      appVersion: 'dev',
      buildId: 'local',
    });
    add({ section: s, name: 'Config template', status: 'ok', detail: 'wrangler.jsonc.example renders' });
  } catch (e) {
    add({
      section: s,
      name: 'Config template',
      status: 'fail',
      detail: e instanceof Error ? e.message : String(e),
      fix: 'git checkout wrangler.jsonc.example',
    });
  }
  const dev = join(c.root, 'wrangler.dev.generated.jsonc');
  if (!existsSync(dev) || !c.openLocalDb)
    add({ section: s, name: 'Local database', status: 'advice', detail: 'not set up yet', fix: 'npm run dev -- --setup-only' });
  else {
    const { db, dispose } = await c.openLocalDb(dev);
    try {
      const files = readdirSync(join(c.root, 'migrations')).filter((f) => f.endsWith('.sql'));
      const applied = (await db.prepare("SELECT name FROM sqlite_master WHERE name = 'd1_migrations'").first())
        ? (await db.prepare('SELECT name FROM d1_migrations').all<{ name: string }>()).results.map((r) => r.name)
        : [];
      const pending = files.filter((f) => !applied.includes(f));
      add(
        pending.length
          ? { section: s, name: 'Local database', status: 'advice', detail: `${pending.length} migration(s) not applied`, fix: 'npm run dev -- --setup-only' }
          : { section: s, name: 'Local database', status: 'ok', detail: `migrated (${files.length})` },
      );
    } finally {
      await dispose();
    }
  }
  let tracked: string[] | null = null;
  try {
    tracked = trackedFiles(c.root);
  } catch {
    add({ section: s, name: 'Portability', status: 'advice', detail: 'not a git checkout; skipped' });
  }
  if (tracked) {
    const findings = scanFiles(tracked, (p) => (existsSync(join(c.root, p)) ? readFileSync(join(c.root, p), 'utf8') : null), PORTABILITY);
    add(
      findings.length
        ? { section: s, name: 'Portability', status: 'fail', detail: `${findings.length} finding(s)`, fix: 'npm run check:portability' }
        : { section: s, name: 'Portability', status: 'ok', detail: `${tracked.length} tracked files clean` },
    );
  }
}

export interface AccountCheckOptions {
  /** Doctor's Free-plan lines (rows written today, database size). Default true. */
  freePlan?: boolean;
  /** 013: more checks that need the installation (its manifest and a temporary config), run before the config is removed. */
  extra?: (config: string, manifest: Manifest) => Promise<void>;
  /** 039: the Scoring runner line. Default: with the Free-plan lines (doctor's, not the launch check's). */
  scoringRunner?: boolean;
  /** The site address to check (default: the custom domain if any, else the workers.dev address). */
  siteBase?: (manifest: Manifest) => string | undefined;
}

/**
 * Sign-in, installation, database, migrations, Worker secrets and site health and version (009 US4).
 * Doctor and 013's launch check share these. The temporary config is removed afterwards.
 */
export async function accountChecks(c: OpsContext, add: (x: Check) => void, opts: AccountCheckOptions = {}): Promise<void> {
  const who = await whoami(c.run, {});
  if (!who.loggedIn) {
    add({ section: 'Cloudflare', name: 'Sign-in', status: 'fail', detail: 'not signed in', fix: 'npx wrangler login (or set CLOUDFLARE_API_TOKEN)' });
    return;
  }
  let m: Manifest | null;
  try {
    m = readManifest(c.root);
  } catch (e) {
    // 018: another product's installation record (or an unreadable one).
    add({
      section: 'Cloudflare',
      name: 'Installation',
      status: 'fail',
      detail: (e as Error).message,
      fix: 'run this product’s tools only on its own installation',
    });
    return;
  }
  add({
    section: 'Cloudflare',
    name: 'Sign-in',
    status: 'ok',
    detail: `${who.accounts.length} account(s)${m?.accountId ? `; using ${who.accounts.find((x) => x.id === m.accountId)?.name ?? m.accountId}` : ''}`,
  });
  if (!m) {
    add({ section: 'Cloudflare', name: 'Installation', status: 'fail', detail: 'no .wa/installation.json in this folder', fix: 'npm run setup' });
    return;
  }
  add({ section: 'Cloudflare', name: 'Installation', status: 'ok', detail: `${m.installationId} (manifest)` });
  const env = accountEnv(m.accountId);
  const prod = join(c.root, PRODUCTION_CONFIG);
  const rendered = existsSync(prod) && readFileSync(prod, 'utf8').includes(m.databaseId);
  add(
    rendered
      ? { section: 'Cloudflare', name: 'Configuration', status: 'ok', detail: `${PRODUCTION_CONFIG} matches the manifest` }
      : {
          section: 'Cloudflare',
          name: 'Configuration',
          status: 'advice',
          detail: `${PRODUCTION_CONFIG} missing or for another database`,
          fix: 'npm run deploy (renders it)',
        },
  );

  const db = await findD1(databaseNameFor(m.installationId), c.run, env).catch(() => null);
  if (!db) {
    add({ section: 'Cloudflare', name: 'Database', status: 'fail', detail: `${m.databaseName} not found in the account`, fix: 'npm run setup' });
    return;
  }
  add({ section: 'Cloudflare', name: 'Database', status: 'ok', detail: `${db.name} reachable` });
  // A config for the read-only calls below, without touching wrangler.jsonc.
  const config = join(c.root, DOCTOR_CONFIG);
  writeFileSync(
    config,
    renderConfig({
      environment: 'production',
      workerName: m.workerName,
      installationId: m.installationId,
      databaseId: db.uuid,
      appVersion: 'doctor',
      buildId: 'doctor',
      ...(m.accountId ? { accountId: m.accountId } : {}),
    }),
  );
  try {
    // 018 (FR-011): the database holds Worked All's data, or none yet.
    const { db: ownerDb, dispose: closeOwnerDb } = await c.openDb(config);
    const owner = await databaseOwnerProblem(ownerDb, FIRST_MIGRATION, db.name).finally(() => closeOwnerDb());
    add(
      owner
        ? {
            section: 'Cloudflare',
            name: 'Database owner',
            status: 'fail',
            detail: owner,
            fix: 'use another --installation-id; never deploy over another product',
          }
        : { section: 'Cloudflare', name: 'Database owner', status: 'ok', detail: 'Worked All data (or none yet)' },
    );
    if (owner) return;
    const pending = await pendingMigrations(db.name, config, c.run, env).catch(() => null);
    add(
      pending === null
        ? { section: 'Cloudflare', name: 'Migrations', status: 'advice', detail: "couldn't list them", fix: 'npm run doctor again later' }
        : pending.length
          ? { section: 'Cloudflare', name: 'Migrations', status: 'fail', detail: `${pending.length} not applied: ${pending.join(', ')}`, fix: 'npm run deploy' }
          : { section: 'Cloudflare', name: 'Migrations', status: 'ok', detail: 'all applied' },
    );
    const names = await secretNames(config, c.run, env);
    if (names === null) add({ section: 'Cloudflare', name: 'Secrets', status: 'fail', detail: 'the Worker isn’t deployed yet', fix: 'npm run deploy' });
    else if (!names.includes('IP_HASH_SALT'))
      add({ section: 'Cloudflare', name: 'Secrets', status: 'fail', detail: 'IP_HASH_SALT is missing', fix: 'npm run deploy (sets it once)' });
    else {
      const optional = OPTIONAL_SECRETS.filter((n) => names.includes(n));
      add({
        section: 'Cloudflare',
        name: 'Secrets',
        status: 'ok',
        detail: `IP_HASH_SALT set${optional.length ? `; also ${optional.join(', ')}` : '; no optional secrets'}`,
      });
    }
    // 032: keys kept on the site are sealed with QRZ_KEY_SECRET. Without it members can keep keys only
    // on their devices (advice); with keys already kept, the daily pulls can't run (a failure).
    if (names !== null && !names.includes('QRZ_KEY_SECRET')) {
      const { db: d1, dispose } = await c.openDb(config);
      let kept = 0;
      try {
        kept = (await d1.prepare("SELECT count(*) AS n FROM qrz_links WHERE storage = 'site'").first<{ n: number }>())?.n ?? 0;
      } catch {
        kept = 0;
      } finally {
        await dispose();
      }
      const fix = 'npx wrangler secret put QRZ_KEY_SECRET (paste 32 random bytes, base64; see docs/OPERATIONS.md)';
      add(
        kept > 0
          ? {
              section: 'Cloudflare',
              name: 'QRZ keys',
              status: 'fail',
              detail: `${kept} kept on the site, but QRZ_KEY_SECRET is missing, so they can't be pulled`,
              fix,
            }
          : {
              section: 'Cloudflare',
              name: 'QRZ keys',
              status: 'advice',
              detail: 'QRZ_KEY_SECRET isn’t set, so members can keep QRZ keys only on their devices',
              fix,
            },
      );
    }

    if (opts.scoringRunner ?? opts.freePlan !== false) add(await scoringRunnerCheck(c, config, m, who.accounts));

    // Site.
    const base = opts.siteBase ? opts.siteBase(m) : m.customDomain ? `https://${m.customDomain}` : m.workerUrl;
    if (!base) add({ section: 'Site', name: 'Health', status: 'fail', detail: 'no address recorded', fix: 'npm run deploy' });
    else {
      const health = await c.fetch(`${base}/api/v1/health`).then(
        async (r) => r.ok && ((await r.json()) as { ok?: boolean }).ok === true,
        () => false,
      );
      add(
        health
          ? { section: 'Site', name: 'Health', status: 'ok', detail: `${base} answers` }
          : {
              section: 'Site',
              name: 'Health',
              status: 'fail',
              detail: `${base} isn't answering`,
              fix: 'wait a minute and run doctor again; then npm run deploy',
            },
      );
      if (health) {
        const v = await c.fetch(`${base}/api/v1/version`).then(
          async (r) => ((await r.json()) as { version?: string }).version ?? null,
          () => null,
        );
        const expected = m.lastDeploy?.version;
        add(
          !expected || v === expected
            ? { section: 'Site', name: 'Version', status: 'ok', detail: `${v}${expected ? ' (the last deploy)' : ''}` }
            : {
                section: 'Site',
                name: 'Version',
                status: 'fail',
                detail: `the site reports ${v}, the last deploy from here was ${expected}`,
                fix: 'npm run deploy',
              },
        );
      }
    }

    // 028: a warning, never a failure, when entities of the country file in force have no flag.
    {
      const { db: d1, dispose } = await c.openDb(config);
      try {
        const v = await createD1RefStore(d1).latestVersion({ compiled: true });
        const flagless = v?.compiledJson ? flaglessEntities(v.compiledJson) : null;
        if (flagless)
          add(
            flagless.length
              ? {
                  section: 'Site',
                  name: 'Flags',
                  status: 'advice',
                  detail: `${flagless.length} entities show the placeholder for want of a table row (${flagless.join(', ')})`,
                  fix: "update radio-kit's flag table",
                }
              : { section: 'Site', name: 'Flags', status: 'ok', detail: 'every entity in the country file in force has a flag' },
          );
      } finally {
        await dispose();
      }
    }

    if (opts.extra) await opts.extra(config, m);
    if (opts.freePlan === false) return;

    // Free plan.
    const { db: d1, dispose } = await c.openDb(config);
    try {
      const day = c.now().toISOString().slice(0, 10);
      const written = (await d1.prepare('SELECT rows_written FROM usage_daily WHERE day = ?1').bind(day).first<{ rows_written: number }>())?.rows_written ?? 0;
      const pct = Math.round((written / FREE_ROWS_WRITTEN) * 100);
      add({
        section: 'Free plan',
        name: 'Rows written today',
        status: pct >= 80 ? 'advice' : 'ok',
        detail: `${written.toLocaleString('en-GB')} of ${FREE_ROWS_WRITTEN.toLocaleString('en-GB')} (${pct}%)`,
        ...(pct >= 80 ? { fix: 'see docs/FREE_TIER_BUDGET.md; heavy rescoring can wait until tomorrow' } : {}),
      });
    } finally {
      await dispose();
    }
    const info = await d1Info(db.name, c.run, env).catch(() => ({ sizeBytes: null }));
    if (info.sizeBytes !== null) {
      const pct = Math.round((info.sizeBytes / FREE_DB_BYTES) * 100);
      add({
        section: 'Free plan',
        name: 'Database size',
        status: pct >= 80 ? 'advice' : 'ok',
        detail: `${(info.sizeBytes / 1024 / 1024).toFixed(1)} MB of 500 MB (${pct}%)`,
        ...(pct >= 80 ? { fix: 'see docs/OPERATIONS.md (pruning, archives)' } : {}),
      });
    }
  } finally {
    rmSync(config, { force: true });
  }
}

/**
 * 039: the runner's limits, as in apps/worker/src/scoring/runner.ts (which loads `cloudflare:workers`,
 * so Node can't import it; doctor.node.test.ts checks they match).
 */
export const RUNNER_DAILY_INVOCATIONS = 20_000;
export const RUNNER_STUCK_SECONDS = 15 * 60;
const RUNNER_BINDING = 'SCORING_RUNNER';
const CF_API = 'https://api.cloudflare.com/client/v4';

export type RunnerState = 'idle' | 'working' | 'paused' | 'out of rounds' | 'switched off' | 'stuck' | 'not deployed' | 'unknown';
export interface RunnerFacts {
  state: RunnerState;
  /** The runner's last round (ISO), from the database's mirror; null if none is recorded. */
  lastRoundAt: string | null;
  queuedRequests: number;
  queuedJobs: number;
  /** Rounds today. */
  rounds: number;
  /** Rows read by scoring today. */
  rowsRead: number;
  limits: { roundsPerDay: number; rowsReadPerDay: number; rowsWrittenPerDay: number };
  /** False when the live Worker's bindings couldn't be read, so the line is from the database alone. */
  bindingsRead: boolean;
  /** The scheduled run's last scoring run (ISO, `job_state`), or null. */
  scheduledRunAt: string | null;
}

const n = (x: number) => x.toLocaleString('en-GB');
const millions = (x: number) => `${(x / 1_000_000).toFixed(1)} M`;
const plural = (x: number, one: string) => `${n(x)} ${one}${x === 1 ? '' : 's'}`;
/** A duration in hours and minutes, `h:mm`. */
const ago = (seconds: number) => {
  const m = Math.max(0, Math.floor(seconds / 60));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};
const iso = (unix: number | null | undefined) => (unix === null || unix === undefined ? null : new Date(unix * 1000).toISOString());

/**
 * Whether the live Worker has the runner's binding, from the Cloudflare API's Worker settings. The
 * token is CLOUDFLARE_API_TOKEN, or Wrangler's own sign-in (`wrangler auth token`); it is never
 * printed. `why` says what stopped the read, for the line's fallback note.
 */
async function runnerBinding(
  c: OpsContext,
  m: Manifest,
  accounts: readonly { id: string }[],
): Promise<{ read: true; bound: boolean } | { read: false; why: string }> {
  const accountId = m.accountId ?? c.env.CLOUDFLARE_ACCOUNT_ID ?? (accounts.length === 1 ? accounts[0]!.id : undefined);
  if (!accountId) return { read: false, why: 'no account id' };
  let token = c.env.CLOUDFLARE_API_TOKEN;
  if (!token) {
    const r = await c.run(['auth', 'token', '--json'], { env: accountEnv(accountId) }).catch(() => null);
    try {
      const t = r?.code === 0 ? (JSON.parse(r.stdout) as { type?: string; token?: string }) : null;
      if (t && (t.type === 'oauth' || t.type === 'api_token') && t.token) token = t.token;
    } catch {
      token = undefined;
    }
  }
  if (!token) return { read: false, why: 'no API token' };
  try {
    const r = await c.fetch(`${CF_API}/accounts/${accountId}/workers/scripts/${encodeURIComponent(m.workerName)}/settings`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (r.status === 404) return { read: true, bound: false };
    if (!r.ok) return { read: false, why: `HTTP ${r.status}` };
    const body = (await r.json()) as { result?: { bindings?: { type?: string; name?: string }[] } };
    const bindings = body.result?.bindings;
    if (!Array.isArray(bindings)) return { read: false, why: 'no bindings in the answer' };
    return { read: true, bound: bindings.some((b) => b.type === 'durable_object_namespace' && b.name === RUNNER_BINDING) };
  } catch {
    return { read: false, why: 'the Cloudflare API is unreachable' };
  }
}

interface RunnerRows {
  usage: { written: number | null; read: number | null; rounds: number | null; last_at: number | null } | undefined;
  requests: { n: number; oldest: number | null } | undefined;
  jobs: { n: number; oldest: number | null } | undefined;
  job: { last_run_at: number | null } | undefined;
  runner: { value_json: string } | undefined;
  switched: { at: number; actor: string; reason: string | null } | undefined;
}

/**
 * 039 (FR-015; contracts/ops.md, research R5): the Scoring runner line. One read-only batch reads
 * today's ledger row (and the last round on record), the pending requests and active jobs (counts and
 * the oldest), the scoring job's row and the switch with its last change; the live Worker's bindings
 * decide "not deployed".
 */
async function scoringRunnerCheck(c: OpsContext, config: string, m: Manifest, accounts: readonly { id: string }[]): Promise<Check> {
  const base = { section: 'Cloudflare', name: 'Scoring runner' } as const;
  const now = Math.floor(c.now().getTime() / 1000);
  const day = c.now().toISOString().slice(0, 10);
  let rows: RunnerRows;
  const { db, dispose } = await c.openDb(config);
  try {
    const [usage, requests, jobs, job, runner, switched] = await db.batch([
      db
        .prepare(
          `SELECT (SELECT rows_written FROM usage_daily WHERE day = ?1) AS written, (SELECT scoring_rows_read FROM usage_daily WHERE day = ?1) AS read,
                  (SELECT runner_rounds FROM usage_daily WHERE day = ?1) AS rounds, (SELECT MAX(runner_last_at) FROM usage_daily) AS last_at`,
        )
        .bind(day),
      db.prepare('SELECT count(*) AS n, MIN(created_at) AS oldest FROM rescore_requests WHERE done_at IS NULL'),
      db.prepare("SELECT count(*) AS n, MIN(updated_at) AS oldest FROM scoring_jobs WHERE status IN ('pending', 'running')"),
      db.prepare("SELECT last_run_at FROM job_state WHERE job = 'scoring'"),
      db.prepare("SELECT value_json FROM settings WHERE key = 'scoring.runner'"),
      db.prepare("SELECT at, actor, reason FROM audit_log WHERE action = 'scoring.runner.set' ORDER BY id DESC LIMIT 1"),
    ]);
    rows = {
      usage: usage!.results[0] as RunnerRows['usage'],
      requests: requests!.results[0] as RunnerRows['requests'],
      jobs: jobs!.results[0] as RunnerRows['jobs'],
      job: job!.results[0] as RunnerRows['job'],
      runner: runner!.results[0] as RunnerRows['runner'],
      switched: switched!.results[0] as RunnerRows['switched'],
    };
  } catch {
    return { ...base, status: 'advice', detail: "couldn't read the database's scoring tables", fix: 'npm run deploy (applies the migrations)' };
  } finally {
    await dispose();
  }
  const binding = await runnerBinding(c, m, accounts);
  const written = rows.usage?.written ?? 0;
  const read = rows.usage?.read ?? 0;
  const rounds = rows.usage?.rounds ?? 0;
  const lastAt = rows.usage?.last_at ?? null;
  const queuedRequests = rows.requests?.n ?? 0;
  const queuedJobs = rows.jobs?.n ?? 0;
  const oldest = [rows.requests?.oldest, rows.jobs?.oldest].filter((x): x is number => typeof x === 'number');
  const queuedSince = queuedRequests + queuedJobs > 0 && oldest.length ? Math.min(...oldest) : null;
  const facts = (state: RunnerState): RunnerFacts => ({
    state,
    lastRoundAt: iso(lastAt),
    queuedRequests,
    queuedJobs,
    rounds,
    rowsRead: read,
    limits: { roundsPerDay: RUNNER_DAILY_INVOCATIONS, rowsReadPerDay: SCORING_READS_PER_DAY, rowsWrittenPerDay: SCORING_ROWS_PER_DAY },
    bindingsRead: binding.read,
    scheduledRunAt: iso(rows.job?.last_run_at),
  });
  const note = binding.read ? '' : `; the Worker's bindings couldn't be read (${binding.why}), so this is from the database alone`;
  const line = (state: RunnerState, status: Status, detail: string, fix?: string): Check => ({
    ...base,
    status,
    detail: `${detail}${note}`,
    ...(fix ? { fix } : {}),
    runner: facts(state),
  });

  if (binding.read && !binding.bound) return line('not deployed', 'fail', 'the live site has no scoring runner', 'npm run deploy');
  if (rows.runner?.value_json === '"off"') {
    const s = rows.switched;
    const why = s
      ? `${s.reason ? `"${s.reason}"` : 'no reason given'}, by ${s.actor.replace(/^organiser:/, '')}, ${new Date(s.at * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`
      : 'no change recorded';
    return line('switched off', 'advice', `switched off (${why}); the scheduled run is scoring`, 'npm run scoring -- runner on --reason "…"');
  }
  if (written >= SCORING_ROWS_PER_DAY)
    return line('paused', 'advice', `paused until 00:00 UTC: today's ${n(SCORING_ROWS_PER_DAY)} rows written are used; it resumes by itself`);
  if (read >= SCORING_READS_PER_DAY)
    return line('paused', 'advice', `paused until 00:00 UTC: today's ${millions(SCORING_READS_PER_DAY)} scoring reads are used; it resumes by itself`);
  if (rounds >= RUNNER_DAILY_INVOCATIONS)
    return line('out of rounds', 'advice', `${n(RUNNER_DAILY_INVOCATIONS)} rounds used today; the scheduled run is scoring until 00:00 UTC`);
  if (queuedSince === null) return line('idle', 'ok', `idle: nothing queued; ${plural(rounds, 'round')} today`);
  if (now - queuedSince > RUNNER_STUCK_SECONDS && (lastAt === null || now - lastAt > RUNNER_STUCK_SECONDS))
    return line(
      'stuck',
      'fail',
      `work queued ${ago(now - queuedSince)} ago with no round ${lastAt === null ? 'recorded' : `since ${ago(now - lastAt)} ago`}`,
      'npm run deploy; if that doesn\'t fix it, see docs/OPERATIONS.md "Scoring runner"',
    );
  return line(
    'working',
    'ok',
    `working: ${lastAt === null ? 'no round recorded' : `last round ${ago(now - lastAt)} ago`}; ${plural(queuedRequests, 'request')}, ${plural(queuedJobs, 'job')} queued; ${n(rounds)} of ${n(RUNNER_DAILY_INVOCATIONS)} rounds; ${millions(read)} of ${millions(SCORING_READS_PER_DAY)} rows read`,
  );
}
