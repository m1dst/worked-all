/**
 * 013 T024 (US3; FR-008, SC-005): `npm run kit:switch` against a stand-in for the tagged kit: a
 * temporary bare copy of ../radio-kit, tagged there only (never in ../radio-kit). `npm install` is
 * injected; a real install runs once in a throwaway worktree (quickstart §3).
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kitLinkProblem } from './rules.js';
import { switchKit, type GitResult, type SwitchDeps } from './switch-kit.js';

const KIT = resolve('..', 'radio-kit');
const dirs: string[] = [];
let bare: string;
const temp = (p: string) => {
  const d = mkdtempSync(join(tmpdir(), p));
  dirs.push(d);
  return d;
};

beforeAll(() => {
  bare = join(temp('kit-standin-'), 'radio-kit.git');
  execFileSync('git', ['clone', '-q', '--bare', KIT, bare]);
  execFileSync('git', ['-C', bare, 'tag', 'v0.1.0', 'HEAD']);
}, 120_000);
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A folder with copies of Worked All's package.json and package-lock.json, on the folder link (as before a switch). */
function project(): string {
  const d = temp('wa-switch-');
  for (const f of ['package.json', 'package-lock.json']) cpSync(f, join(d, f));
  const pkg = readFileSync(join(d, 'package.json'), 'utf8').replace(/"@sdarc\/radio-kit":\s*"[^"]*"/, '"@sdarc/radio-kit": "file:../radio-kit"');
  writeFileSync(join(d, 'package.json'), pkg);
  return d;
}
const bytes = (d: string) => ['package.json', 'package-lock.json'].map((f) => readFileSync(join(d, f), 'utf8'));

interface Rec {
  deps: SwitchDeps;
  lines: string[];
  gitCalls: { args: string[]; env: Record<string, string> }[];
  installs: Record<string, string>[];
}
function deps(root: string, over: Partial<SwitchDeps> = {}, installCode = 0): Rec {
  const lines: string[] = [];
  const gitCalls: Rec['gitCalls'] = [];
  const installs: Record<string, string>[] = [];
  const realGit = (args: string[], env: Record<string, string>): GitResult => {
    gitCalls.push({ args, env });
    try {
      return {
        code: 0,
        stdout: execFileSync('git', args, { encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }),
        stderr: '',
      };
    } catch (e) {
      const x = e as { status?: number; stdout?: string; stderr?: string };
      return { code: x.status ?? 1, stdout: x.stdout ?? '', stderr: x.stderr ?? '' };
    }
  };
  return {
    lines,
    gitCalls,
    installs,
    deps: {
      root,
      env: {},
      git: realGit,
      install: (env) => {
        installs.push(env);
        return { code: installCode, stdout: '', stderr: installCode ? 'npm ERR! simulated failure' : '' };
      },
      out: (l) => void lines.push(l),
      ...over,
    },
  };
}

describe('kit:switch', () => {
  it('a tag that does not exist is refused and nothing changes', async () => {
    const d = project();
    const before = bytes(d);
    const r = deps(d);
    expect(await switchKit(['--tag', 'v9.9.9', '--repo', bare], r.deps)).toBe(1);
    expect(r.lines.join('\n')).toContain(`✗ tag v9.9.9 not found in ${bare}`);
    expect(bytes(d)).toEqual(before);
    expect(r.installs).toEqual([]);
  });

  it('a local stand-in: the dependency names the tag, the lockfile is installed, and check:kit-link then refuses a switch back', async () => {
    const d = project();
    const old = readFileSync(join(d, 'package.json'), 'utf8');
    const r = deps(d);
    expect(await switchKit(['--tag', 'v0.1.0', '--repo', bare], r.deps)).toBe(0);
    const pkg = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    const spec = pkg.dependencies['@sdarc/radio-kit']!;
    expect(spec).toMatch(/^git\+file:\/\/\/?.*radio-kit\.git#v0\.1\.0$/);
    expect(r.installs.length).toBe(1);
    expect(kitLinkProblem(readFileSync(join(d, 'package.json'), 'utf8'), old)).toBeNull();
    expect(r.lines.join('\n')).toMatch(/✓ tag v0\.1\.0 found/);
    expect(r.lines.join('\n')).toMatch(/! a local stand-in: check:kit-link guards github: tags only/);
    expect(r.lines.join('\n')).toMatch(/run npm test, then commit package\.json, package-lock\.json and \.npmrc/);
    // Only the dependency changed; the rest of package.json is as it was.
    const a = JSON.parse(old) as Record<string, unknown>;
    expect({ ...pkg, dependencies: { ...pkg.dependencies, '@sdarc/radio-kit': 'x' } }).toEqual({
      ...a,
      dependencies: { ...(a.dependencies as object), '@sdarc/radio-kit': 'x' },
    });
  }, 120_000);

  it('the GitHub repository (default): writes github:m1dst/radio-kit#<tag>, and check:kit-link refuses going back', async () => {
    const d = project();
    const old = readFileSync(join(d, 'package.json'), 'utf8');
    const r = deps(d, { git: () => ({ code: 0, stdout: 'abc123\trefs/tags/v0.1.0\n', stderr: '' }) });
    expect(await switchKit(['--tag', 'v0.1.0'], r.deps)).toBe(0);
    const now = readFileSync(join(d, 'package.json'), 'utf8');
    expect(JSON.parse(now).dependencies['@sdarc/radio-kit']).toBe('github:m1dst/radio-kit#v0.1.0');
    expect(kitLinkProblem(now, old)).toMatch(/back to a local link/);
    expect(r.lines.join('\n')).toContain('✓ check:kit-link will now refuse a switch back to a folder link');
  });

  it('an install failure restores package.json and package-lock.json byte for byte, and removes the .npmrc it added', async () => {
    const d = project();
    const before = bytes(d);
    const r = deps(d, {}, 1);
    expect(await switchKit(['--tag', 'v0.1.0', '--repo', bare], r.deps)).toBe(1);
    expect(bytes(d)).toEqual(before);
    expect(existsSync(join(d, '.npmrc'))).toBe(false);
    expect(r.lines.join('\n')).toMatch(/✗ npm install failed[\s\S]*restored package\.json, package-lock\.json and \.npmrc/);
  }, 120_000);

  it('npm 12 refuses git dependencies by default: the switch adds allow-git=root to .npmrc (keeping what is there)', async () => {
    const d = project();
    writeFileSync(join(d, '.npmrc'), 'fund=false');
    const r = deps(d);
    expect(await switchKit(['--tag', 'v0.1.0', '--repo', bare], r.deps)).toBe(0);
    expect(readFileSync(join(d, '.npmrc'), 'utf8')).toBe('fund=false\nallow-git=root\n');
    expect(r.lines.join('\n')).toContain('✓ .npmrc: allow-git=root');
    // Already set: left alone.
    const again = deps(d, { git: () => ({ code: 0, stdout: 'abc\trefs/tags/v0.2.0\n', stderr: '' }) });
    expect(await switchKit(['--tag', 'v0.2.0'], again.deps)).toBe(0);
    expect(readFileSync(join(d, '.npmrc'), 'utf8')).toBe('fund=false\nallow-git=root\n');
    // A failure restores the .npmrc that was there before.
    const e = project();
    writeFileSync(join(e, '.npmrc'), 'fund=false\n');
    expect(await switchKit(['--tag', 'v0.1.0', '--repo', bare], deps(e, {}, 1).deps)).toBe(1);
    expect(readFileSync(join(e, '.npmrc'), 'utf8')).toBe('fund=false\n');
  }, 120_000);

  it('the token goes to git only through GIT_CONFIG_* environment variables: never in argv or the output', async () => {
    const d = project();
    const r = deps(d, {
      env: { RADIO_KIT_TOKEN: 'SENTINEL-TOKEN' },
      git: (args, env) => {
        r.gitCalls.push({ args, env });
        return { code: 128, stdout: '', stderr: 'fatal: unable to access https://x-access-token:SENTINEL-TOKEN@github.com/m1dst/radio-kit/' };
      },
    });
    expect(await switchKit(['--tag', 'v0.1.0'], r.deps)).toBe(1);
    const call = r.gitCalls[0]!;
    expect(call.args.join(' ')).not.toContain('SENTINEL-TOKEN');
    expect(call.env.GIT_CONFIG_COUNT).toBe('1');
    expect(call.env.GIT_CONFIG_KEY_0).toBe('url.https://x-access-token:SENTINEL-TOKEN@github.com/m1dst/radio-kit.insteadOf');
    expect(call.env.GIT_CONFIG_VALUE_0).toBe('https://github.com/m1dst/radio-kit');
    expect(r.lines.join('\n')).not.toContain('SENTINEL-TOKEN');
    expect(r.lines.join('\n')).toContain('***');
  });

  it('no access: says how to give it, and changes nothing', async () => {
    const d = project();
    const before = bytes(d);
    const r = deps(d, {
      git: () => ({ code: 128, stdout: '', stderr: "remote: Repository not found.\nfatal: could not read Username for 'https://github.com'" }),
    });
    expect(await switchKit(['--tag', 'v0.1.0'], r.deps)).toBe(1);
    expect(r.lines.join('\n')).toContain("✗ can't read https://github.com/m1dst/radio-kit.git: set RADIO_KIT_TOKEN (docs/INSTALL.md#radio-kit-access)");
    expect(bytes(d)).toEqual(before);
  });

  it.each([[[]], [['--tag', 'latest']], [['--tag', 'v0.1.0', 'extra']], [['--bogus', 'x', '--tag', 'v0.1.0']]])('usage errors exit 2: %j', async (argv) => {
    const r = deps(project());
    expect(await switchKit(argv, r.deps)).toBe(2);
    expect(r.lines[0]).toMatch(/^✗ usage: npm run kit:switch -- --tag vX\.Y\.Z/);
  });

  it('the stand-in was tagged in the temporary copy only, never in ../radio-kit', () => {
    expect(existsSync(KIT)).toBe(true);
    expect(execFileSync('git', ['-C', KIT, 'tag', '--list', 'v0.1.0'], { encoding: 'utf8' }).trim()).toBe('');
    writeFileSync(join(temp('noop-'), 'x'), '');
  });
});
