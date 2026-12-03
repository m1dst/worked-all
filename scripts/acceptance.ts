/**
 * `npm run acceptance -- [--only AC1,AC5] [--no-browser] [--json]` (014 US2; FR-012;
 * contracts/cli.md). It runs the automated checks behind WORKED_ALL_SPEC §13's nine acceptance
 * criteria, reads the records of manual checks and owner-accepted exceptions
 * (docs/acceptance/records.json), and prints the status table. It writes
 * test-results/acceptance/status.{md,json} and exits 1 on any gap.
 *
 * Tools run through Node and their JavaScript entries, with no shell (scripts/ops/cross-platform.ts).
 * Each check's output goes to test-results/acceptance/logs/.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, platform, release } from 'node:os';
import { dirname, join } from 'node:path';
import { CRITERIA, type Check, type Criterion } from './acceptance/criteria.js';
import { buildReport, exitCode, renderMarkdown, renderTable, type CheckResult, type Records } from './acceptance/status.js';
import { UsageError, parseArgs } from './admin/args.js';
import { runIfMain } from './lib/is-main.js';
import { REPO_ROOT } from './ops/product.js';

export type CheckRunner = (check: Check) => Promise<Omit<CheckResult, 'check'>>;
export interface AcceptanceDeps {
  criteria: readonly Criterion[];
  runner: CheckRunner;
  records: Records;
  /** The last change to the site's pages (ISO), for stale manual checks. */
  siteChangedAt: string | null;
  commit: string;
  now(): Date;
  machine: { os: string; cpus: number; node: string };
  out(line: string): void;
  write(path: string, text: string): void;
}

const USAGE = 'usage: npm run acceptance -- [--only AC1,AC5] [--no-browser] [--json]';
const OUT = 'test-results/acceptance';

export const checkLabel = (c: Check) =>
  c.kind === 'vitest'
    ? `vitest ${c.project} ${c.files.join(' ')}`
    : c.kind === 'playwright'
      ? `playwright ${c.specs.join(' ')}${c.project ? ` (${c.project})` : ''}`
      : `private ${c.runner}`;

export async function runAcceptance(argv: readonly string[], d: AcceptanceDeps): Promise<number> {
  let only: Set<string> | null = null;
  let browser: boolean;
  let json: boolean;
  try {
    const a = parseArgs(argv, ['no-browser']);
    if (a.positional.length || [...a.flags.keys()].some((k) => !['only', 'no-browser', 'json'].includes(k))) throw new UsageError(USAGE);
    const ids = a.get('only');
    if (ids !== undefined) {
      only = new Set(ids.split(',').map((x) => x.trim().toUpperCase()));
      if ([...only].some((x) => !d.criteria.some((c) => c.id === x))) throw new UsageError(USAGE);
    }
    browser = !a.has('no-browser');
    json = a.has('json');
  } catch (e) {
    if (e instanceof UsageError) {
      d.out(`✗ ${USAGE}`);
      return 2;
    }
    throw e;
  }

  // Each distinct check runs once, however many criteria cite it.
  const done = new Map<string, CheckResult>();
  const results = new Map<string, CheckResult[]>();
  for (const c of d.criteria) {
    const list: CheckResult[] = [];
    for (const check of c.checks) {
      const label = checkLabel(check);
      const skip = (only && !only.has(c.id)) || (!browser && check.kind === 'playwright');
      if (skip) {
        list.push({ check: label, outcome: 'not run', ms: 0 });
        continue;
      }
      let r = done.get(label);
      if (!r) {
        if (!json) d.out(`… ${c.id}: ${label}`);
        r = { check: label, ...(await d.runner(check)) };
        if (r.outcome === 'failed' && !r.detail) r.detail = label;
        done.set(label, r);
      }
      list.push(r);
    }
    results.set(c.id, list);
  }

  const report = buildReport(d.criteria, results, d.records, {
    siteChangedAt: d.siteChangedAt,
    commit: d.commit,
    ranAt: d
      .now()
      .toISOString()
      .replace(/\.\d{3}Z$/, 'Z'),
    machine: d.machine,
  });
  d.write(`${OUT}/status.json`, `${JSON.stringify(report, null, 2)}\n`);
  d.write(`${OUT}/status.md`, renderMarkdown(report));
  if (json) d.out(JSON.stringify(report, null, 2));
  else {
    d.out('');
    for (const l of renderTable(report).split('\n')) d.out(l);
  }
  return exitCode(report);
}

/** The real runner: Vitest, Playwright and the AC2 script, each through Node, output to a log file. */
function nodeRunner(root: string): CheckRunner {
  const bin = {
    vitest: join(root, 'node_modules', 'vitest', 'vitest.mjs'),
    playwright: join(root, 'node_modules', '@playwright', 'test', 'cli.js'),
    tsx: join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
  };
  let n = 0;
  return async (check) => {
    const args =
      check.kind === 'vitest'
        ? [bin.vitest, 'run', '--project', check.project, ...check.files]
        : check.kind === 'playwright'
          ? // --project=<name>: Playwright's --project takes several values and would swallow the spec path.
            [bin.playwright, 'test', '-c', 'playwright.acceptance.config.ts', ...(check.project ? [`--project=${check.project}`] : []), ...check.specs]
          : [bin.tsx, join('scripts', 'acceptance', 'wae-2025.ts')];
    const t0 = Date.now();
    const r = spawnSync(process.execPath, args, {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
      maxBuffer: 256 * 1024 * 1024,
    });
    const ms = Date.now() - t0;
    const log = join(OUT, 'logs', `${String(++n).padStart(2, '0')}-${check.kind}.log`);
    mkdirSync(dirname(join(root, log)), { recursive: true });
    writeFileSync(join(root, log), `${process.execPath} ${args.join(' ')}\n\n${r.stdout ?? ''}${r.stderr ?? ''}`);
    if (check.kind === 'private') {
      const last = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
      try {
        const p = JSON.parse(last) as { outcome: 'passed' | 'failed' | 'unavailable'; detail: string };
        return { outcome: p.outcome, ms, detail: p.detail };
      } catch {
        return { outcome: 'failed', ms, detail: `the WAE 2025 runner gave no result (see ${log})` };
      }
    }
    return r.status === 0 ? { outcome: 'passed', ms } : { outcome: 'failed', ms, detail: `${checkLabel(check)} (see ${log})` };
  };
}

function git(args: string[]): string | null {
  try {
    return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const records = JSON.parse(readFileSync(join(REPO_ROOT, 'docs', 'acceptance', 'records.json'), 'utf8')) as Records;
  rmSync(join(REPO_ROOT, OUT, 'logs'), { recursive: true, force: true });
  return runAcceptance(argv, {
    criteria: CRITERIA,
    runner: nodeRunner(REPO_ROOT),
    records,
    siteChangedAt: git(['log', '-1', '--format=%cI', '--', 'apps/web/src']),
    commit: git(['rev-parse', '--short', 'HEAD']) ?? 'unknown',
    now: () => new Date(),
    machine: { os: `${platform()} ${release()}`, cpus: cpus().length, node: process.version },
    out: (l) => console.log(l),
    write: (path, text) => {
      mkdirSync(dirname(join(REPO_ROOT, path)), { recursive: true });
      writeFileSync(join(REPO_ROOT, path), text);
    },
  });
}

runIfMain(import.meta.url, main);
