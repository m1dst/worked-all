/**
 * `npm run deploy` (009 US2; research R5; contracts/cli.md): updates an existing installation
 * without questions. The point-in-time bookmark is recorded before migrations, so every failure
 * after it can print the way back. `--dry-run` builds and validates with no account; `--ci` takes
 * every value from the environment.
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  applyMigrations,
  CloudflareLimitError,
  databaseOwnerProblem,
  deployWorker,
  describeRateLimit,
  ensureApiRateLimit,
  findD1,
  runSmoke,
  secretNames,
  timeTravelBookmark,
  waitForHealthy,
} from '@sdarc/radio-kit/ops';
import { parseArgs, type Args } from '../admin/args.js';
import { accountEnv, KIT_MISSING, siteChecks, StepFailed, stepLine, UsageError, type OpsContext } from './common.js';
import { isValidInstallationId, readManifest, writeManifest, type Manifest } from './installation.js';
import { databaseNameFor, FIRST_MIGRATION, LOCAL_DB_ID, PRODUCTION_CONFIG, renderConfig, workerNameFor } from './product.js';

export const DEPLOY_BOOLEANS = ['ci', 'dry-run', 'skip-smoke'] as const;
const TOTAL = 8;
const DRY_RUN_CONFIG = 'wrangler.dryrun.generated.jsonc';

export interface Target {
  installationId: string;
  accountId: string | undefined;
  customDomain: string | undefined;
  /** 024: the organiser email sender (WA_ORGANISER_EMAIL_FROM), when email is set up. */
  organiserEmailFrom?: string | undefined;
  /** ADR-0036: WA_EMAIL_SERVICE, `resend` (default) or `cloudflare`. */
  emailService?: 'resend' | 'cloudflare' | undefined;
  manifest: Manifest | null;
}

export function rollbackLines(database: string, bookmark: string | null, config = PRODUCTION_CONFIG): string[] {
  return [
    'Rollback:',
    bookmark
      ? `  database: npx wrangler d1 time-travel restore ${database} --bookmark=${bookmark} -c ${config}`
      : `  database: no bookmark was recorded; see docs/OPERATIONS.md (restore from a backup or a time-travel timestamp)`,
    `  site:     npx wrangler rollback -c ${config}`,
  ];
}

export async function deploy(c: OpsContext, argv: readonly string[]): Promise<number> {
  let a: Args;
  try {
    a = parseArgs(argv, DEPLOY_BOOLEANS);
    if (a.positional.length) throw new UsageError(`Unexpected argument "${a.positional[0]}".`);
    if (a.has('ci') && a.has('skip-smoke')) throw new UsageError('--skip-smoke can’t be used with --ci: automatic deploys always run the smoke checks.');
  } catch (e) {
    if (e instanceof UsageError) {
      c.out(`✗ ${e.message}`);
      return 2;
    }
    throw e;
  }
  if (!c.kitPresent()) {
    c.out(`✗ ${KIT_MISSING}`);
    return 1;
  }
  try {
    return a.has('dry-run') ? await dryRun(c, a) : await runDeploy(c, a);
  } catch (e) {
    if (e instanceof UsageError) {
      c.out(`✗ ${e.message}`);
      return 2;
    }
    if (e instanceof StepFailed || e instanceof CloudflareLimitError) {
      c.out(`✗ ${e.message}`);
      return 1;
    }
    throw e;
  }
}

/** The installation to act on: from the environment with --ci, else the manifest (015's watch uses it too). */
/** ADR-0036: WA_EMAIL_SERVICE; anything other than `cloudflare` means Resend. */
export function emailServiceFrom(v: string | undefined): 'resend' | 'cloudflare' {
  return v?.trim().toLowerCase() === 'cloudflare' ? 'cloudflare' : 'resend';
}

export function resolveTarget(c: OpsContext, a: Args): Target {
  if (a.has('ci')) {
    const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'WA_INSTALLATION_ID'].filter((n) => !c.env[n]);
    if (missing.length) throw new UsageError(`--ci needs ${missing.join(', ')} in the environment (docs/CI.md).`);
    const installationId = a.get('installation-id') ?? c.env.WA_INSTALLATION_ID!;
    if (!isValidInstallationId(installationId)) throw new UsageError(`WA_INSTALLATION_ID "${installationId}" isn't a valid installation id.`);
    return {
      installationId,
      accountId: c.env.CLOUDFLARE_ACCOUNT_ID,
      customDomain: c.env.WA_CUSTOM_DOMAIN || undefined,
      organiserEmailFrom: c.env.WA_ORGANISER_EMAIL_FROM || undefined,
      emailService: emailServiceFrom(c.env.WA_EMAIL_SERVICE),
      manifest: null,
    };
  }
  const manifest = readManifest(c.root);
  const installationId = a.get('installation-id') ?? c.env.WA_INSTALLATION_ID ?? manifest?.installationId;
  if (!installationId) throw new UsageError('No installation to deploy: run `npm run setup` first, or pass --installation-id (or set WA_INSTALLATION_ID).');
  if (!isValidInstallationId(installationId)) throw new UsageError(`"${installationId}" isn't a valid installation id.`);
  const same = manifest?.installationId === installationId ? manifest : null;
  return {
    installationId,
    accountId: c.env.CLOUDFLARE_ACCOUNT_ID ?? same?.accountId,
    customDomain: c.env.WA_CUSTOM_DOMAIN || same?.customDomain,
    organiserEmailFrom: c.env.WA_ORGANISER_EMAIL_FROM || undefined,
    emailService: emailServiceFrom(c.env.WA_EMAIL_SERVICE),
    manifest: same,
  };
}

async function dryRun(c: OpsContext, a: Args): Promise<number> {
  const installationId = a.get('installation-id') ?? c.env.WA_INSTALLATION_ID ?? readManifest(c.root)?.installationId ?? 'worked-all-dry-run';
  if (!isValidInstallationId(installationId)) throw new UsageError(`"${installationId}" isn't a valid installation id.`);
  const { version, build } = c.version();
  const config = join(c.root, DRY_RUN_CONFIG);
  writeFileSync(
    config,
    renderConfig({
      environment: 'production',
      workerName: workerNameFor(installationId),
      installationId,
      databaseId: LOCAL_DB_ID,
      appVersion: version,
      buildId: build,
    }),
  );
  c.out(`Dry run for ${installationId} (version ${version}); no Cloudflare account is used.`);
  await c.build();
  c.out('✓ Site built; bundle within budget');
  await c.validate(config);
  c.out(`✓ Worker bundle and configuration valid (${DRY_RUN_CONFIG}, git-ignored). Nothing was published.`);
  return 0;
}

async function runDeploy(c: OpsContext, a: Args): Promise<number> {
  const ci = a.has('ci');
  const step = (n: number, title: string, mark: '✓' | '!' | '✗', detail: string) => c.out(stepLine(n, TOTAL, title, mark, detail));
  const t = resolveTarget(c, a);
  const env = accountEnv(t.accountId);
  const databaseName = databaseNameFor(t.installationId);
  const workerName = workerNameFor(t.installationId);
  step(1, 'Installation', '✓', `${t.installationId}${t.manifest ? ' (from .wa/installation.json)' : ''}`);

  // Nothing changes before the database is found.
  const db = await findD1(databaseName, c.run, env);
  if (!db) throw new StepFailed(`[2/${TOTAL}] Database ${databaseName} doesn't exist in this account. Nothing was changed. Run \`npm run setup\` first.`);
  step(2, 'Database', '✓', `found ${databaseName}`);

  const { version, build } = c.version();
  const configPath = join(c.root, PRODUCTION_CONFIG);
  writeFileSync(
    configPath,
    renderConfig({
      environment: 'production',
      workerName,
      installationId: t.installationId,
      databaseId: db.uuid,
      appVersion: version,
      buildId: build,
      ...(t.accountId ? { accountId: t.accountId } : {}),
      ...(t.customDomain ? { customDomain: t.customDomain } : {}),
      ...(t.organiserEmailFrom ? { organiserEmailFrom: t.organiserEmailFrom } : {}),
      ...(t.emailService ? { emailService: t.emailService } : {}),
    }),
  );
  // 018 (FR-011): a database holding another product's data is refused before any change.
  const { db: d1, dispose } = await c.openDb(configPath);
  const owner = await databaseOwnerProblem(d1, FIRST_MIGRATION, databaseName).finally(() => dispose());
  if (owner) throw new StepFailed(`[3/${TOTAL}] ${owner}`);
  step(3, 'Configuration', '✓', `${PRODUCTION_CONFIG} rendered for version ${version} (build ${build})`);

  const bookmark = await timeTravelBookmark(databaseName, configPath, c.run, env);
  step(
    4,
    'Rollback point',
    bookmark ? '✓' : '!',
    bookmark ? `bookmark ${bookmark}` : "couldn't read a time-travel bookmark; continuing (see docs/OPERATIONS.md)",
  );
  const failAfterBookmark = (message: string): never => {
    c.out(`✗ ${message}`);
    for (const l of rollbackLines(databaseName, bookmark)) c.out(l);
    throw new StepFailed('Deploy stopped.');
  };

  try {
    const out = await applyMigrations(databaseName, configPath, c.run, env);
    step(5, 'Migrations', '✓', /No migrations to apply/i.test(out) ? 'up to date' : 'applied');
  } catch (e) {
    return failAfterBookmark(`[5/${TOTAL}] Migrations failed; the site was not published. ${e instanceof Error ? e.message : String(e)}`);
  }

  try {
    await c.build();
    await c.validate(configPath);
  } catch (e) {
    return failAfterBookmark(`[6/${TOTAL}] Build failed; the site was not published. ${e instanceof Error ? e.message : String(e)}`);
  }
  step(6, 'Build', '✓', 'site built, bundle within budget, Worker validated');

  let url: string | null;
  try {
    const names = (await secretNames(configPath, c.run, env)) ?? [];
    const secrets: Record<string, string> = names.includes('IP_HASH_SALT') ? {} : { IP_HASH_SALT: c.randomHex(32) };
    url = (await deployWorker({ config: configPath, secrets, message: `deploy ${version}`, env, run: c.run })).url;
    step(7, 'Publish', '✓', `published ${version}${Object.keys(secrets).length ? '; set IP_HASH_SALT (was missing)' : ''}`);
  } catch (e) {
    return failAfterBookmark(`[7/${TOTAL}] Publishing failed. ${e instanceof Error ? e.message : String(e)}`);
  }

  const base = t.customDomain ? `https://${t.customDomain}` : (url ?? t.manifest?.workerUrl ?? null);
  if (a.has('skip-smoke')) step(8, 'Smoke checks', '!', 'skipped (--skip-smoke)');
  else {
    if (!base) return failAfterBookmark(`[8/${TOTAL}] Smoke checks: Wrangler didn't report the site's address.`);
    if (!(await waitForHealthy(base, { ...c.wait, fetchImpl: c.fetch })))
      return failAfterBookmark(`[8/${TOTAL}] Smoke checks: ${base} didn't answer its health check.`);
    const results = await runSmoke(base, siteChecks({ version, ...(t.manifest ? { clubName: t.manifest.settings.clubName } : {}) }, c.wait), {
      fetchImpl: c.fetch,
    });
    const failed = results.filter((r) => !r.ok);
    step(8, 'Smoke checks', failed.length ? '✗' : '✓', results.map((r) => `${r.name} ${r.ok ? 'ok' : `failed (${r.detail})`}`).join('; '));
    if (failed.length) return failAfterBookmark(`A smoke check failed: ${failed.map((r) => r.name).join(', ')}.`);
  }

  // The zone's /api/ flood guard (radio-kit ADR-0006): added when missing, never a failure.
  const rateLimit = t.customDomain
    ? describeRateLimit(await ensureApiRateLimit({ hostname: t.customDomain, token: c.env.CLOUDFLARE_API_TOKEN, fetchImpl: c.fetch }))
    : null;
  if (rateLimit) c.out(rateLimit);

  const at = c.now().toISOString();
  if (!ci && t.manifest)
    writeManifest(
      c.root,
      {
        ...t.manifest,
        ...(url ? { workerUrl: url } : {}),
        lastDeploy: { at, version, build, ...(base ? { url: base } : {}), ...(bookmark ? { bookmark } : {}) },
      },
      c.now(),
    );
  if (ci && c.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      c.env.GITHUB_STEP_SUMMARY,
      [
        '## Deployed',
        '',
        `- Version: ${version} (build ${build})`,
        `- Address: ${base ?? 'unknown'}`,
        `- Rollback bookmark: ${bookmark ?? 'none recorded'}`,
        ...(rateLimit ? [`- Rate limit: ${rateLimit.split('\n')[0]}`] : []),
        '',
      ].join('\n'),
    );
  c.out('');
  c.out(`Deployed ${version} to ${base ?? workerName}.`);
  if (bookmark)
    c.out(
      `If you need to undo it: ${rollbackLines(databaseName, bookmark)
        .slice(1)
        .map((l) => l.trim())
        .join('; ')}`,
    );
  return 0;
}
