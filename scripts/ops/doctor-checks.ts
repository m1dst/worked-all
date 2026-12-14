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
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { flaglessEntities } from '../../apps/worker/src/refdata/flag-coverage.js';

export type Status = 'ok' | 'advice' | 'fail';
export interface Check {
  section: 'Toolchain' | 'Local' | 'Cloudflare' | 'Site' | 'Free plan';
  name: string;
  status: Status;
  detail: string;
  fix?: string;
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
