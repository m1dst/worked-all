/**
 * End-to-end helpers (004): unique callsigns, direct SQL against the e2e server's local D1 (for
 * set-up only: lists, settings, contests), the organiser CLI, and UI journeys.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';

const port = Number(process.env.WA_E2E_PORT ?? 8788);
export const CONFIG = resolve('wrangler.e2e.generated.jsonc');
export const STATE = resolve('.wrangler', `e2e-state-${port}`);
const wranglerJs = resolve(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js');

const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
// Each test process starts somewhere random in the whole space (9 × 23³ ≈ 109,000 calls), not just
// the first 600, so two processes sharing a database rarely meet (021: list_periods collisions in CI).
let n = Math.floor(Math.random() * 9 * LETTERS.length ** 3);
/** A fresh, valid UK callsign per call (M<digit><3 letters>). */
export function uniqueCallsign(prefix = 'M'): string {
  n++;
  const l = (i: number) => LETTERS[Math.floor(n / LETTERS.length ** i) % LETTERS.length];
  return `${prefix}${(n % 9) + 1}${l(2)}${l(1)}${l(0)}`;
}

/** Runs SQL against the e2e database (set-up only; the site itself is exercised through the UI). */
const SQL_ATTEMPTS = 4;

/**
 * Runs one statement against the e2e database. Local D1 sometimes answers "internal error" while
 * the e2e server holds the database file (seen in CI on the members-list insert), so that error,
 * and only that one, is retried a few times after a short pause.
 */
export function sql(statement: string): void {
  for (let attempt = 1; ; attempt++) {
    try {
      execFileSync(process.execPath, [wranglerJs, 'd1', 'execute', 'DB', '-c', CONFIG, '--local', '--persist-to', STATE, '--command', statement], {
        stdio: 'pipe',
        env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' },
      });
      return;
    } catch (e) {
      const said = `${(e as { stdout?: Buffer }).stdout ?? ''}${(e as { stderr?: Buffer }).stderr ?? ''}`;
      if (attempt >= SQL_ATTEMPTS || !/internal error/i.test(said)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500 * attempt);
    }
  }
}

export function setRegistrationMode(mode: 'open' | 'lists' | 'allowlist' | 'closed'): void {
  sql(
    `INSERT INTO settings (key, value_json, updated_at) VALUES ('registration.mode', '"${mode}"', 0) ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json`,
  );
}

/** Runs an organiser CLI command (`npm run entrants` or `npm run refdata`) against the e2e database; returns stdout. */
export type Tool = 'entrants' | 'refdata' | 'archive' | 'scoring' | 'results' | 'admin';
export function cli(tool: Tool, args: string[], extraEnv: Record<string, string> = {}): string {
  try {
    return run(tool, args, extraEnv);
  } catch (e) {
    const x = e as { stdout?: string; stderr?: string };
    const said = `${x.stdout ?? ''}${(x.stderr ?? '').replace(/^\(node:\d+\) Warning: .*\n(\(Use .*\n)?/gm, '')}`.trim();
    throw new Error(`npm run ${tool} -- ${args.join(' ')} failed:\n${said}`, { cause: e });
  }
}

function run(tool: Tool, args: string[], extraEnv: Record<string, string>): string {
  return execFileSync(
    process.execPath,
    [resolve('node_modules/tsx/dist/cli.mjs'), resolve(`scripts/${tool}.ts`), ...args, '--config', CONFIG, '--persist-to', STATE, '--as', 'e2e'],
    {
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...extraEnv },
    },
  );
}

/** An organiser command run at a test time (013: `WA_TEST_NOW`, honoured for local databases only). */
export function cliAt(tool: Tool, args: string[], at: string): string {
  return cli(tool, args, { WA_TEST_NOW: at });
}

let ipN = Math.floor(Math.random() * 200);
/** Per-context server clock (`X-WA-Test-Now`; the e2e server runs with ENVIRONMENT=test). */
const clocks = new WeakMap<object, number>();

/**
 * Gives a browser context its own client address, as Cloudflare would, so the per-address
 * registration limit (5 an hour) applies per simulated visitor rather than to the whole run.
 */
export async function ownAddress(page: Page): Promise<void> {
  ipN++;
  const now = clocks.get(page.context());
  await page.context().setExtraHTTPHeaders({
    'CF-Connecting-IP': `198.51.${Math.floor(ipN / 250) % 250}.${(ipN % 250) + 1}`,
    ...(now ? { 'X-WA-Test-Now': String(now) } : {}),
  });
}

/** Sets "now" (Unix seconds) for both the site's server and the page's own clock. Call before registering. */
export async function useClock(page: Page, now: number): Promise<void> {
  clocks.set(page.context(), now);
  await page.clock.setFixedTime(new Date(now * 1000));
  await ownAddress(page);
}

/** Registers through the site and confirms the key dialog; returns the key. */
export async function registerViaUi(page: Page, callsign: string, opts: { next?: string } = {}): Promise<string> {
  await ownAddress(page);
  await page.goto(`/register${opts.next ? `?next=${encodeURIComponent(opts.next)}` : ''}`);
  await page.getByLabel('Your callsign').fill(callsign);
  await page.getByRole('button', { name: 'Register' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const key = (await page.getByTestId('access-key').textContent())!.trim();
  expect(key).toMatch(/^WA-/);
  await page.getByRole('checkbox', { name: /I have saved my access key/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog).toBeHidden();
  return key;
}

export async function signInViaUi(page: Page, callsign: string, key: string): Promise<void> {
  await ownAddress(page);
  await page.goto('/signin');
  await page.getByLabel('Callsign', { exact: true }).fill(callsign);
  await page.getByLabel('Access key', { exact: true }).fill(key);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/account$/);
}

/**
 * The main navigation, opening the menu first at narrow widths (021: below 900 px the sections sit
 * behind a "Menu" button).
 */
export async function mainNav(page: Page): Promise<Locator> {
  const menu = page.getByRole('button', { name: 'Menu' });
  if ((await menu.isVisible()) && (await menu.getAttribute('aria-expanded')) !== 'true') await menu.click();
  return page.getByRole('navigation', { name: 'Main' });
}

/**
 * 023 (ADR-0024): a secret-bonus scope's fingerprint, computed as the engine does. Playwright can't
 * load the engine's TypeScript from node_modules; keys are sorted as radio-kit's canonicalJson sorts
 * them, and registering a contest checks the result, so a drift fails loudly.
 */
export function secretFingerprint(contest: string, s: { scope: string; salt: string; rules: unknown }): string {
  const sortKeys = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sortKeys)
      : v !== null && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
          )
        : v;
  return createHash('sha256')
    .update(`worked-all-secret-bonuses|${contest}|${s.scope}|${s.salt}|${JSON.stringify(sortKeys(s.rules))}`)
    .digest('hex');
}
