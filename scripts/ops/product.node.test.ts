/**
 * 009 T005: every config Worked All renders from wrangler.jsonc.example is one Wrangler reads,
 * with the right binding, crons, assets and vars, and nothing left unrendered.
 */
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { experimental_readRawConfig } from 'wrangler';
import { LOCAL_DB_ID, renderConfig, REPO_ROOT, type ConfigInput } from './product.js';

function read(c: ConfigInput) {
  const text = renderConfig(c);
  // Written beside the repository root's layout so relative paths resolve as in real use.
  const file = join(REPO_ROOT, `wrangler.product-test-${c.environment}.generated.jsonc`);
  writeFileSync(file, text);
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { text, raw: experimental_readRawConfig({ config: file }).rawConfig as Record<string, any> };
  } finally {
    rmSync(file, { force: true });
  }
}

const common = { appVersion: '0.1.42', buildId: 'abc1234-202612030812' };

describe('renderConfig', () => {
  it('production: the database id, account and domain come from the input; no local-only vars', () => {
    const { text, raw } = read({
      ...common,
      environment: 'production',
      workerName: 'test-club',
      installationId: 'test-club',
      databaseId: '11111111-2222-4333-8444-555555555555',
      accountId: '0123456789abcdef0123456789abcdef',
      customDomain: 'awards.example.org',
    });
    expect(text).not.toMatch(/__[A-Z_]+__/);
    expect(text.split('\n')[0]).toMatch(/^\/\/ GENERATED .*do not commit/);
    expect(raw.name).toBe('test-club');
    expect(raw.account_id).toBe('0123456789abcdef0123456789abcdef');
    expect(raw.routes).toEqual([{ pattern: 'awards.example.org', custom_domain: true }]);
    expect(raw.workers_dev).toBe(false);
    expect(raw.preview_urls).toBe(false);
    expect(raw.d1_databases).toEqual([
      { binding: 'DB', database_name: 'test-club-db', database_id: '11111111-2222-4333-8444-555555555555', migrations_dir: 'migrations' },
    ]);
    expect(raw.triggers).toEqual({ crons: ['*/5 * * * *'] });
    expect(raw.assets).toMatchObject({ directory: 'apps/web/dist', binding: 'ASSETS', run_worker_first: ['/api/*', '/wrapped/*'] });
    expect(raw.vars).toEqual({
      ENVIRONMENT: 'production',
      INSTALLATION_ID: 'test-club',
      APP_VERSION: '0.1.42',
      BUILD_ID: 'abc1234-202612030812',
      COUNTRY_FILE_URL: 'https://www.country-files.com/cty/cty.dat',
      MEMBERS_CSV_COLUMN: 'Callsign',
    });
  });

  it('development: the local id, the local salt and the dev server origins', () => {
    const { raw } = read({
      ...common,
      environment: 'development',
      workerName: 'worked-all-dev',
      installationId: 'worked-all-dev',
      databaseId: LOCAL_DB_ID,
      devOrigins: ['http://localhost:5173'],
    });
    expect(raw.account_id).toBeUndefined();
    expect(raw.routes).toBeUndefined();
    expect(raw.workers_dev).toBe(true);
    expect(raw.preview_urls).toBe(false);
    expect(raw.d1_databases[0].database_id).toBe(LOCAL_DB_ID);
    expect(raw.d1_databases[0].database_name).toBe('worked-all-dev-db');
    expect(raw.vars).toMatchObject({ ENVIRONMENT: 'development', IP_HASH_SALT: 'local-only-salt', DEV_ALLOWED_ORIGINS: 'http://localhost:5173' });
  });

  it('test (e2e): no dev origins', () => {
    const { raw } = read({ ...common, environment: 'test', workerName: 'worked-all-e2e', installationId: 'worked-all-e2e', databaseId: LOCAL_DB_ID });
    expect(raw.vars.ENVIRONMENT).toBe('test');
    expect(raw.vars.DEV_ALLOWED_ORIGINS).toBeUndefined();
    expect(raw.vars.IP_HASH_SALT).toBe('local-only-salt');
  });

  it('024, ADR-0036: organiser email adds the sender, and the send_email binding only for Cloudflare', () => {
    const base = { ...common, environment: 'production' as const, workerName: 'wa-x', installationId: 'wa-x', databaseId: 'd' };
    const resend = read({ ...base, organiserEmailFrom: 'organisers@example.org' }).raw;
    expect(resend.vars.ORGANISER_EMAIL_FROM).toBe('organisers@example.org');
    expect(resend.send_email).toBeUndefined();
    const { raw } = read({ ...base, organiserEmailFrom: 'organisers@example.org', emailService: 'cloudflare' });
    expect(raw.send_email).toEqual([{ name: 'EMAIL' }]);
    expect(raw.vars.ORGANISER_EMAIL_FROM).toBe('organisers@example.org');
    expect(raw.vars.IP_HASH_SALT).toBeUndefined();
    expect(read(base).raw.send_email).toBeUndefined();
    expect(() => renderConfig({ ...base, organiserEmailFrom: 'not an address' })).toThrow(/isn't an email address/);
  });
  it('039 release A, ADR-0041: every environment declares the scoring runner, with no account value', () => {
    const base = { ...common, workerName: 'wa-x', installationId: 'wa-x', databaseId: 'd' };
    for (const environment of ['production', 'development', 'test'] as const) {
      const { text, raw } = read({ ...base, environment });
      expect(raw.durable_objects).toEqual({ bindings: [{ name: 'SCORING_RUNNER', class_name: 'ScoringRunner' }] });
      // The tag never changes, and the legacy migrations form is kept: Cloudflare can't go back from `exports`.
      expect(raw.migrations).toEqual([{ tag: 'adr-0041-scoring-runner', new_sqlite_classes: ['ScoringRunner'] }]);
      expect(raw.durable_objects.bindings[0]).not.toHaveProperty('script_name');
      expect(text).not.toMatch(/__[A-Z_]+__/);
    }
    // With the email binding as well, both blocks survive.
    const both = read({ ...base, environment: 'production', organiserEmailFrom: 'organisers@example.org', emailService: 'cloudflare' }).raw;
    expect(both.send_email).toEqual([{ name: 'EMAIL' }]);
    expect(both.durable_objects.bindings).toHaveLength(1);
  });
});
