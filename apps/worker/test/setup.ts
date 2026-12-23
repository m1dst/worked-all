/** Worker test setup (003): migrate Miniflare's D1 once, then start every test from the seeded state. */
import { applyD1Migrations, env } from 'cloudflare:test';
import { beforeEach } from 'vitest';
import { resetDb } from './helpers.js';

declare global {
  // Cloudflare's Env is extended by declaration merging, which needs a namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      /** ADR-0041: the scoring runner, declared in wrangler.test.jsonc. */
      SCORING_RUNNER?: DurableObjectNamespace<import('../src/scoring/runner.js').ScoringRunner>;
      TEST_MIGRATIONS: import('cloudflare:test').D1Migration[];
      MEMBERS_CSV_URL?: string;
      MEMBERS_CSV_COLUMN?: string;
      INVITED_CSV_URLS?: string;
      COUNTRY_FILE_URL?: string;
      ENVIRONMENT?: string;
      INSTALLATION_ID?: string;
      IP_HASH_SALT?: string;
      TURNSTILE_SECRET_KEY?: string;
      DEV_ALLOWED_ORIGINS?: string;
      QRZ_KEY_SECRET?: string;
      QRZ_KEY_SECRET_OLD?: string;
      QRZ_API_URL?: string;
    }
  }
}

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

beforeEach(() => resetDb());
