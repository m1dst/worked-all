/**
 * 009 T012: Worked All's rules for the CI checks (research R10), the kit-link rule (FR-016), the
 * cross-platform guard (FR-019), and this repository passing its own checks.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { scanFiles } from '@sdarc/radio-kit/ops';
import { describe, expect, it } from 'vitest';
import { main as checkKitLink } from './check-kit-link.js';
import { main as checkMigrations } from './check-migrations.js';
import { main as checkPortability } from './check-portability.js';
import { ALLOWED, findIssues, findNpmScriptIssues } from './cross-platform.js';
import { REPO_ROOT } from './product.js';
import { kitLinkProblem, PORTABILITY, reviewedMigrations } from './rules.js';

const CLUB = ['sdarc', 'net'].join('.');
// Built at run time so this file doesn't trip the check it tests.
const SHEET = ['https:', '', 'sheets.club-site.org', 'members.csv'].join('/');
const WORKERS_HOST = ['club-site', 'someone', 'workers', 'dev'].join('.');
const findingsFor = (files: Record<string, string>) =>
  scanFiles(Object.keys(files), (p) => files[p] ?? null, PORTABILITY).map((f) => `${f.path}:${f.line} ${f.rule}`);
const quiet = () => undefined;

describe("Worked All's portability rules", () => {
  it('flag a workers.dev host anywhere, with or without a scheme', () => {
    expect(findingsFor({ 'docs/x.md': `Open ${WORKERS_HOST}`, 'src/a.ts': `const u = 'https://${WORKERS_HOST}';` })).toEqual([
      'docs/x.md:1 workers.dev host of an installation',
      'src/a.ts:1 workers.dev address of an installation',
    ]);
    expect(findingsFor({ 'docs/x.md': 'Your site is at `<worker>.<subdomain>.workers.dev` or *.workers.dev, e.g. my-club.example.workers.dev' })).toEqual([]);
  });

  it(`flag the club's domain outside Markdown and contest sources`, () => {
    expect(
      findingsFor({
        'apps/worker/src/x.ts': `const d = 'workedall.${CLUB}';`,
        'docs/INSTALL.md': `workedall.${CLUB}`,
        'contests/presets/wae-2025.json': `"Source: https://${CLUB}/x"`,
      }),
    ).toEqual(['apps/worker/src/x.ts:1 club domain in code or config']);
  });

  it('flag membership sheet addresses', () => {
    expect(findingsFor({ '.dev.vars.example': `MEMBERS_CSV_URL=${SHEET}` })).toEqual(['.dev.vars.example:1 members sheet address']);
    expect(findingsFor({ 'a.ts': `INVITED_CSV_URLS={"G":"${SHEET}"}` })).toEqual(['a.ts:1 invited clubs sheet addresses']);
    expect(findingsFor({ 'a.ts': 'env.MEMBERS_CSV_URL = undefined' })).toEqual([]);
    expect(findingsFor({ 'a.ts': 'MEMBERS_CSV_URL: \'https://sheet.test/m.csv\', INVITED_CSV_URLS: \'{"G":"https://sheet.example.test/g.csv"}\'' })).toEqual(
      [],
    );
  });

  it('forbid generated, installation and private files, and real country files', () => {
    const forbidden = [
      'wrangler.jsonc',
      'wrangler.dev.generated.jsonc',
      'wrangler.e2e.generated.jsonc',
      '.wa/installation.json',
      '.dev.vars',
      '.env',
      'data/private/contests/wae-2027.json',
      'backups/x.sql',
      'x.wabak',
      'cty.dat',
      'data/cty.dat',
    ];
    const files = Object.fromEntries(
      [...forbidden, 'contests/presets/__fixtures__/_shared/cty-test.dat', 'packages/refdata/test/fixtures/cty-older.dat', 'wrangler.jsonc.example'].map(
        (p) => [p, ''],
      ),
    );
    expect(findingsFor(files)).toEqual(forbidden.map((p) => `${p}:0 generated or private file must not be committed`));
  });
});

describe('the kit-link rule', () => {
  const pkg = (dep: string) => JSON.stringify({ dependencies: { '@sdarc/radio-kit': dep } });
  it('refuses a switch from a tag back to a local link', () => {
    expect(kitLinkProblem(pkg('github:m1dst/radio-kit#v0.2.0'), pkg('file:../radio-kit'))).toMatch(/back to a local link/);
  });
  it('allows everything else', () => {
    expect(kitLinkProblem(pkg('file:../radio-kit'), pkg('file:../radio-kit'))).toBeNull();
    expect(kitLinkProblem(pkg('file:../radio-kit'), pkg('github:m1dst/radio-kit#v0.2.0'))).toBeNull();
    expect(kitLinkProblem(pkg('github:m1dst/radio-kit#v0.2.0'), pkg('github:m1dst/radio-kit#v0.3.0'))).toBeNull();
    expect(kitLinkProblem(null, pkg('file:../radio-kit'))).toBeNull();
  });
});

describe('migrations/.reviewed', () => {
  it('lists 0001 to 0006 and nothing newer', () => {
    expect(reviewedMigrations(REPO_ROOT)).toEqual([
      '0001_refdata.sql',
      '0002_entrants.sql',
      '0003_scoring.sql',
      '0004_public.sql',
      '0005_results.sql',
      '0006_amendments.sql',
    ]);
  });
});

describe('cross-platform guard (FR-019)', () => {
  it('flags each Windows-unsafe pattern', () => {
    const bad = [
      ["spawn('npx', ['wrangler', 'dev'])", 'shimmed-command'],
      ["execFileSync('wrangler.cmd', [])", 'shimmed-command'],
      ['spawn(cmd, args, { shell: true })', 'shell-true'],
      ["import { execSync } from 'node:child_process';", 'shell-string'],
      ["const p = process.cwd() + '/wrangler.jsonc';", 'hand-built-path'],
      ['const p = `${__dirname}\\\\data`;', 'hand-built-path'],
      ["writeFileSync('/tmp/x', '')", 'posix-path'],
      ["if (process.platform === 'darwin') {}", 'platform-check'],
    ] as const;
    for (const [src, rule] of bad)
      expect(
        findIssues(src).map((i) => i.rule),
        src,
      ).toContain(rule);
    for (const good of [
      "spawn(process.execPath, [bin, 'dev'])",
      "execFileSync('git', ['rev-parse', 'HEAD'])",
      "join(process.cwd(), 'wrangler.jsonc')",
      "// spawn('npx', [])",
    ])
      expect(findIssues(good), good).toEqual([]);
  });

  it('flags sh-only npm scripts', () => {
    expect(findNpmScriptIssues({ a: 'NODE_ENV=production vite build' })).toHaveLength(1);
    expect(findNpmScriptIssues({ a: "vitest run --exclude '**/x.ts'" })).toHaveLength(1);
    expect(findNpmScriptIssues({ a: 'rm -rf dist && vite build' })).toHaveLength(1);
    expect(findNpmScriptIssues({ a: 'cat x.txt' })).toHaveLength(1);
    expect(findNpmScriptIssues({ a: 'tsx scripts/setup.ts', b: 'vitest run --project worker' })).toEqual([]);
  });

  it('scripts/ (outside tests) and package.json pass, with only the reviewed exceptions', () => {
    const scripts = join(REPO_ROOT, 'scripts');
    const problems: string[] = [];
    const files = readdirSync(scripts, { recursive: true, encoding: 'utf8' }).filter(
      (f) => f.endsWith('.ts') && !/\.test\.ts$|test-helpers\.ts$|fake-account\.ts$/.test(f),
    );
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) {
      const rel = relative(scripts, join(scripts, f)).split(sep).join('/');
      const allowed = new Set((ALLOWED[rel] ?? []).map((a) => a.rule));
      for (const i of findIssues(readFileSync(join(scripts, f), 'utf8')))
        if (!allowed.has(i.rule)) problems.push(`scripts/${rel}:${i.line} [${i.rule}] ${i.text}`);
    }
    expect(problems, 'See scripts/ops/cross-platform.ts for the portable alternatives').toEqual([]);
    for (const [rel, entries] of Object.entries(ALLOWED)) {
      const found = new Set(findIssues(readFileSync(join(scripts, ...rel.split('/')), 'utf8')).map((i) => i.rule));
      for (const { rule } of entries) expect(found.has(rule), `scripts/${rel} no longer needs ${rule}`).toBe(true);
    }
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(findNpmScriptIssues(pkg.scripts)).toEqual([]);
  });
});

describe('this repository passes its own checks', () => {
  it('check:portability', async () => {
    const errors: string[] = [];
    const code = await checkPortability([], REPO_ROOT, quiet, (m) => errors.push(m));
    expect(errors).toEqual([]);
    expect(code).toBe(0);
  });

  it('check:migrations (fresh apply included)', async () => {
    const errors: string[] = [];
    expect(await checkMigrations([], REPO_ROOT, quiet, (m) => errors.push(m))).toBe(0);
    expect(errors).toEqual([]);
  });

  it('check:kit-link', async () => {
    expect(await checkKitLink(['--base', 'HEAD'], REPO_ROOT, quiet, quiet)).toBe(0);
  });
});
