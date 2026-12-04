/**
 * 015 (research R8): the installation's database for the season watch, opened as the launch check
 * does. Only read-only Wrangler calls are allowed (`readOnlyRunner`), the configuration goes to a
 * git-ignored file (wrangler.jsonc is untouched), and run.ts adds the read-only database guard.
 * With --ci the installation comes from the environment, exactly as `deploy --ci` takes it.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findD1, type OpenD1Result } from '@sdarc/radio-kit/ops';
import { parseArgs } from '../admin/args.js';
import { accountEnv, StepFailed, type OpsContext } from '../ops/common.js';
import { DEPLOY_BOOLEANS, resolveTarget, type Target } from '../ops/deploy-steps.js';
import { readOnlyRunner } from '../ops/launch-checks.js';
import { databaseNameFor, renderConfig, workerNameFor } from '../ops/product.js';

export const WATCH_CONFIG = 'wrangler.watch.generated.jsonc';

export function watchTarget(c: OpsContext, ci: boolean): Target {
  return resolveTarget(c, parseArgs(ci ? ['--ci'] : [], DEPLOY_BOOLEANS));
}

export async function openInstallationDb(c: OpsContext, t: Target): Promise<OpenD1Result> {
  const run = readOnlyRunner(c.run);
  const name = databaseNameFor(t.installationId);
  const db = await findD1(name, run, accountEnv(t.accountId));
  if (!db) throw new StepFailed(`database ${name} not found in the Cloudflare account`);
  const config = join(c.root, WATCH_CONFIG);
  writeFileSync(
    config,
    renderConfig({
      environment: 'production',
      workerName: workerNameFor(t.installationId),
      installationId: t.installationId,
      databaseId: db.uuid,
      appVersion: 'watch',
      buildId: 'watch',
      ...(t.accountId ? { accountId: t.accountId } : {}),
    }),
  );
  return c.openDb(config);
}
