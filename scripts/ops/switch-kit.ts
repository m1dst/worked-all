/**
 * `npm run kit:switch -- --tag vX.Y.Z [--repo <url-or-path>]` (013 US3; FR-008; research R4;
 * contracts/cli.md): moves Worked All's radio-kit dependency from the local folder link to a tagged
 * release. It resolves the tag first and changes nothing when it can't. It keeps package.json and
 * package-lock.json in memory and writes them back if `npm install` fails. Afterwards check:kit-link
 * refuses a switch back to a folder link (009 FR-016).
 *
 * radio-kit is public, so no token is needed. If one is set (RADIO_KIT_TOKEN or GITHUB_TOKEN), it
 * reaches git only through GIT_CONFIG_* environment variables. It never goes on a command line or
 * into a file, and any output that echoes it shows *** instead.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs, UsageError } from '../admin/args.js';
import { runIfMain } from '../lib/is-main.js';
import { REPO_ROOT } from './product.js';
import { kitLinkProblem } from './rules.js';

export const KIT_REPO = 'https://github.com/m1dst/radio-kit.git';
const KIT_PREFIX = 'https://github.com/m1dst/radio-kit';
const KIT = '@sdarc/radio-kit';
const FILES = ['package.json', 'package-lock.json'] as const;
const USAGE = 'usage: npm run kit:switch -- --tag vX.Y.Z [--repo <url-or-path>]';
/** npm 12 refuses git dependencies by default (allow-git=none); "root" allows only package.json's own. */
export const NPMRC_LINE = 'allow-git=root';

export interface GitResult {
  code: number;
  stdout: string;
  stderr: string;
}
export interface SwitchDeps {
  root: string;
  env: Record<string, string | undefined>;
  git(args: string[], env: Record<string, string>): GitResult;
  /** `npm install` in `root`, with this extra environment. */
  install(env: Record<string, string>): GitResult;
  out(line: string): void;
}

/** The GIT_CONFIG_* variables that give git the token for the kit's GitHub URL. */
export function tokenEnv(token: string | undefined): Record<string, string> {
  if (!token) return {};
  return {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `url.https://x-access-token:${token}@github.com/m1dst/radio-kit.insteadOf`,
    GIT_CONFIG_VALUE_0: KIT_PREFIX,
  };
}

export async function switchKit(argv: readonly string[], d: SwitchDeps): Promise<number> {
  let tag: string;
  let repo: string;
  try {
    const a = parseArgs(argv);
    if (a.positional.length || [...a.flags.keys()].some((k) => k !== 'tag' && k !== 'repo')) throw new UsageError(USAGE);
    tag = a.get('tag') ?? '';
    if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new UsageError(USAGE);
    repo = a.get('repo') ?? KIT_REPO;
  } catch (e) {
    if (e instanceof UsageError) {
      d.out(`✗ ${USAGE}`);
      return 2;
    }
    throw e;
  }
  const token = d.env.RADIO_KIT_TOKEN || d.env.GITHUB_TOKEN || undefined;
  const scrub = (s: string) => (token ? s.split(token).join('***') : s);
  const env = repo === KIT_REPO ? tokenEnv(token) : {};
  const local = repo !== KIT_REPO && !/^[a-z+]+:\/\//.test(repo);
  const repoPath = local ? (isAbsolute(repo) ? repo : resolve(d.root, repo)) : repo;

  // 1. Resolve the tag; nothing has changed yet.
  const r = d.git(['ls-remote', '--tags', repoPath, `refs/tags/${tag}`], env);
  if (r.code !== 0) {
    const why = scrub(r.stderr.trim());
    if (/Authentication failed|could not read Username|Repository not found|403|401/i.test(why))
      d.out(`✗ can't read ${repo}: check the repository address (docs/INSTALL.md#radio-kit-access)`);
    else d.out(`✗ can't read ${repo}`);
    if (why) d.out(`    ${why.split('\n').join('\n    ')}`);
    d.out('Nothing was changed.');
    return 1;
  }
  if (!r.stdout.includes(`refs/tags/${tag}`)) {
    d.out(`✗ tag ${tag} not found in ${repo}`);
    d.out('Nothing was changed. The owner creates the tag (docs/LAUNCH.md).');
    return 1;
  }
  d.out(`✓ tag ${tag} found in ${repo}`);

  // 2. Switch, keeping the files to write back on failure.
  const saved = Object.fromEntries(FILES.map((f) => [f, readFileSync(join(d.root, f), 'utf8')])) as Record<(typeof FILES)[number], string>;
  const npmrcPath = join(d.root, '.npmrc');
  const npmrc = existsSync(npmrcPath) ? readFileSync(npmrcPath, 'utf8') : null;
  const restore = () => {
    for (const f of FILES) writeFileSync(join(d.root, f), saved[f]);
    if (npmrc === null) rmSync(npmrcPath, { force: true });
    else writeFileSync(npmrcPath, npmrc);
  };
  const pkg = JSON.parse(saved['package.json']) as { dependencies?: Record<string, string> };
  const before = pkg.dependencies?.[KIT] ?? '(none)';
  const spec = local ? `git+${pathToFileURL(repoPath).href}#${tag}` : `github:m1dst/radio-kit#${tag}`;
  pkg.dependencies = { ...pkg.dependencies, [KIT]: spec };
  const indent = /^\{\n(\s+)"/.exec(saved['package.json'])?.[1] ?? '  ';
  const next = `${JSON.stringify(pkg, null, indent)}\n`;
  writeFileSync(join(d.root, 'package.json'), next);
  d.out(`✓ ${KIT}: ${before} → ${spec}`);
  // npm 12 fetches no git dependency by default; allow only the ones package.json itself names.
  if (!/^\s*allow-git\s*=/m.test(npmrc ?? '')) {
    writeFileSync(npmrcPath, `${npmrc ? `${npmrc.replace(/\n?$/, '\n')}` : ''}${NPMRC_LINE}\n`);
    d.out(`✓ .npmrc: ${NPMRC_LINE} (git dependencies only from package.json itself)`);
  }
  const inst = d.install(env);
  if (inst.code !== 0) {
    restore();
    d.out('✗ npm install failed:');
    const tail = scrub(`${inst.stderr}${inst.stdout}`).trim().split('\n').slice(-15);
    for (const l of tail) d.out(`    ${l}`);
    d.out('Nothing kept: restored package.json, package-lock.json and .npmrc (run npm ci to restore node_modules).');
    if (/EALLOWGIT/.test(`${inst.stderr}${inst.stdout}`)) {
      // npm 12.2 refuses the locked git+ssh URL of a root dependency as "non-root" (seen 2026-12-08).
      d.out('Hint: this npm refused the kit as a "non-root" git dependency, although package.json names it.');
      d.out('  Either use the Node version in .nvmrc (as CI does), or, if you accept it for this one install, run');
      d.out(`  npm_config_allow_git=all npm run kit:switch -- --tag ${tag}`);
    }
    return 1;
  }
  d.out('✓ npm install updated package-lock.json');

  // 3. From now on check:kit-link refuses a switch back to a folder link.
  const back = saved['package.json'].replace(/"@sdarc\/radio-kit":\s*"[^"]*"/, `"${KIT}": "file:../radio-kit"`);
  if (kitLinkProblem(next, back)) d.out('✓ check:kit-link will now refuse a switch back to a folder link');
  else d.out('! a local stand-in: check:kit-link guards github: tags only (this is a rehearsal of the switch)');
  d.out('');
  d.out('Next: run npm test, then commit package.json, package-lock.json and .npmrc (pushing needs owner approval).');
  return 0;
}

/** npm's JavaScript entry, run with Node itself (no `.cmd` shim, no shell; scripts/ops/cross-platform.ts). */
export function npmCli(env: Record<string, string | undefined> = process.env): string | null {
  const candidates = [
    env.npm_execpath,
    join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  return candidates.find((p): p is string => Boolean(p && p.endsWith('.js') && existsSync(p))) ?? null;
}

function nodeDeps(): SwitchDeps {
  const run = (file: string, args: string[], extra: Record<string, string>): GitResult => {
    const r = spawnSync(file, args, { cwd: REPO_ROOT, encoding: 'utf8', env: { ...process.env, ...extra } });
    return { code: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error) : '') };
  };
  const cli = npmCli();
  return {
    root: REPO_ROOT,
    env: process.env,
    git: (args, extra) => run('git', args, extra),
    install: (extra) =>
      cli
        ? run(process.execPath, [cli, 'install', '--no-audit', '--no-fund'], extra)
        : { code: 1, stdout: '', stderr: "can't find npm's npm-cli.js; run this through npm run kit:switch" },
    out: (l) => console.log(l),
  };
}

export async function main(argv: string[]): Promise<number> {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
  } catch {
    console.log('✗ git is needed for kit:switch');
    return 1;
  }
  return switchKit(argv, nodeDeps());
}

runIfMain(import.meta.url, main);
