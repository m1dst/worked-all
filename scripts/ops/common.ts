/**
 * What setup, deploy and doctor share (009 research R4, R5, R7): the context they run in (so tests
 * use a scripted fake account, a local database and a fake site), the radio-kit check, the build,
 * and Worked All's smoke checks. The runners in scripts/ wire the real Node pieces.
 */
import type { OpenD1Result, SmokeCheck, WaitOptions, WranglerRunner } from '@sdarc/radio-kit/ops';
import type { AdminFiles } from '../admin/context.js';
import { KIT_MISSING } from '../lib/kit-present.js';

export { UsageError } from '../admin/args.js';
/** A step that can't continue; the message says what to do. */
export class StepFailed extends Error {}

export interface Prompts {
  ask(question: string, fallback?: string): Promise<string>;
  /** Hidden input, for secret values. */
  secret(question: string): Promise<string>;
  confirm(question: string, fallback?: boolean): Promise<boolean>;
}

export interface OpsContext {
  /** The repository root: wrangler.jsonc and .wa/ are written here. */
  root: string;
  run: WranglerRunner;
  /** The process environment (secret values come from here or a hidden prompt, never arguments). */
  env: Record<string, string | undefined>;
  /** Opens the installation's database through a config (remote bindings in real use). */
  openDb(configPath: string): Promise<OpenD1Result>;
  /** Opens a local (Miniflare) database through a config, for doctor's local checks. */
  openLocalDb?(configPath: string): Promise<OpenD1Result>;
  fetch: typeof fetch;
  now(): Date;
  out(line: string): void;
  /** Absent with --yes or without a terminal. */
  prompts?: Prompts;
  /** Interactive `wrangler login` (absent without a terminal). */
  login?(): Promise<void>;
  files: AdminFiles;
  readFile(path: string): Promise<string>;
  /** A local file's bytes (021: the club logo for --club-logo). */
  readBytes(path: string): Promise<Uint8Array>;
  /** True when @sdarc/radio-kit resolves (FR-015). */
  kitPresent(): boolean;
  nodeVersion: string;
  gitPresent(): boolean;
  /** Builds the SPA and checks the bundle budget. */
  build(): Promise<void>;
  /** `wrangler deploy --dry-run` for a config (deploy's validation step). */
  validate(configPath: string): Promise<void>;
  randomHex(bytes: number): string;
  version(): { version: string; build: string };
  /** Waiting options for the smoke checks (tests make them instant). */
  wait?: WaitOptions;
  /** Tests only: allow the synthetic country file for a "remote" (fake) database. */
  allowSyntheticCountryFile?: boolean;
}

export { KIT_MISSING };

/** FR-015: stop before any Cloudflare call when the kit is missing. */
export function requireKit(c: OpsContext): void {
  if (!c.kitPresent()) throw new StepFailed(KIT_MISSING);
}

export function nodeVersionOk(v: string): boolean {
  const [maj = 0, min = 0] = v.replace(/^v/, '').split('.').map(Number);
  return maj > 22 || (maj === 22 && min >= 12);
}

/** Worked All's smoke checks (FR-007): health, the version just deployed, the home page, the club's name. */
export function siteChecks(expect: { version: string; clubName?: string }, wait: WaitOptions = {}): SmokeCheck[] {
  return [
    {
      name: 'Health',
      run: async (base, f) => {
        const r = await f(`${base}/api/v1/health`);
        const j = (await r.json()) as { ok?: boolean };
        if (!r.ok || j.ok !== true) throw new Error(`health answered ${r.status}`);
        return 'database reachable';
      },
    },
    {
      name: 'Version',
      run: async (base, f) => {
        const { waitForVersion } = await import('@sdarc/radio-kit/ops');
        const seen = await waitForVersion(base, expect.version, { ...wait, fetchImpl: f });
        if (seen !== expect.version) throw new Error(`expected ${expect.version}, the site reports ${seen ?? 'nothing'}`);
        return seen;
      },
    },
    {
      name: 'Home page',
      run: async (base, f) => {
        const r = await f(`${base}/`);
        if (!r.ok || !(await r.text()).includes('id="root"')) throw new Error(`the home page answered ${r.status}`);
        return 'served';
      },
    },
    {
      name: 'Club settings',
      run: async (base, f) => {
        const r = await f(`${base}/api/v1/config`);
        const j = (await r.json()) as { clubName?: string };
        if (!r.ok) throw new Error(`/api/v1/config answered ${r.status}`);
        if (expect.clubName && j.clubName !== expect.clubName) throw new Error(`the club's name is "${j.clubName}", expected "${expect.clubName}"`);
        return j.clubName ?? '';
      },
    },
  ];
}

/** The Cloudflare account for Wrangler calls. */
export const accountEnv = (accountId: string | undefined): Record<string, string> => (accountId ? { CLOUDFLARE_ACCOUNT_ID: accountId } : {});

/** One numbered step's status line. */
export function stepLine(n: number, total: number, title: string, mark: '✓' | '!' | '✗', detail: string): string {
  return `[${n}/${total}] ${title}: ${mark} ${detail}`;
}
