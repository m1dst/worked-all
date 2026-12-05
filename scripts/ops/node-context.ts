/**
 * The real OpsContext for `npm run setup`, `deploy` and `doctor` (009 T019): the project's
 * Wrangler, remote D1 bindings through radio-kit's `openD1`, terminal prompts (hidden for secret
 * values), the SPA build and the bundle budget. Imported only after `kitInstalled()` passed, since
 * it imports the kit.
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import { buildId, openD1, productVersion, wranglerBinPath, wranglerRunnerFor } from '@sdarc/radio-kit/ops';
import { nodeFiles } from '../admin.js';
import { viteBin } from '../lib/local-site.js';
import type { OpsContext, Prompts } from './common.js';
import type { GhRunner } from './launch-checks.js';
import { REPO_ROOT } from './product.js';

function inherit(args: string[], cwd = REPO_ROOT): Promise<void> {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
    child.on('error', fail);
    child.on('exit', (code) => (code === 0 ? ok() : fail(new Error(`${args.slice(0, 2).join(' ')} exited with ${code}`))));
  });
}

function question(text: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Echo nothing while the secret is typed.
      const write = (rl as unknown as { _writeToOutput?: (s: string) => void })._writeToOutput;
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
        if (s.includes(text)) write?.call(rl, s);
      };
    }
    rl.question(text, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

export const terminalPrompts: Prompts = {
  ask: async (q, fallback) => {
    const a = (await question(`${q}${fallback ? ` [${fallback}]` : ''}: `)).trim();
    return a || fallback || '';
  },
  secret: async (q) => (await question(`${q}: `, true)).trim(),
  confirm: async (q, fallback = false) => {
    const a = (await question(`${q} [${fallback ? 'Y/n' : 'y/N'}] `)).trim();
    return a ? /^y(es)?$/i.test(a) : fallback;
  },
};

export function nodeContext(opts: { interactive: boolean }): OpsContext {
  const bin = wranglerBinPath(REPO_ROOT);
  const run = wranglerRunnerFor(bin);
  return {
    root: REPO_ROOT,
    run,
    env: process.env,
    openDb: (configPath) => openD1({ configPath, binding: 'DB', remote: true }),
    openLocalDb: (configPath) => openD1({ configPath, binding: 'DB', remote: false }),
    fetch,
    now: () => new Date(),
    out: (line) => console.log(line),
    ...(opts.interactive ? { prompts: terminalPrompts, login: () => inherit([bin, 'login']) } : {}),
    files: nodeFiles,
    readFile: (p) => readFile(isAbsolute(p) ? p : join(REPO_ROOT, p), 'utf8'),
    readBytes: async (p) => new Uint8Array(await readFile(isAbsolute(p) ? p : join(REPO_ROOT, p))),
    kitPresent: () => true,
    nodeVersion: process.version,
    gitPresent: () => {
      try {
        execFileSync('git', ['--version'], { stdio: 'ignore' });
        return true;
      } catch {
        return false;
      }
    },
    build: async () => {
      await inherit([viteBin(), 'build', '--config', join(REPO_ROOT, 'apps', 'web', 'vite.config.ts')]);
      await inherit(['--import', 'tsx', join(REPO_ROOT, 'scripts', 'check-bundle.ts')]);
    },
    validate: async (configPath) => {
      const r = await run(['deploy', '--dry-run', '--outdir', join(REPO_ROOT, '.wrangler', 'build'), '-c', configPath]);
      if (r.code !== 0) throw new Error(`wrangler deploy --dry-run failed:\n${(r.stderr || r.stdout).trim().slice(-1500)}`);
    },
    randomHex: (bytes) => randomBytes(bytes).toString('hex'),
    version: () => ({
      version: productVersion(join(REPO_ROOT, 'package.json'), { cwd: REPO_ROOT, buildNumberVar: 'WA_BUILD_NUMBER' }),
      build: buildId({ cwd: REPO_ROOT, ...(process.env.WA_BUILD_SHA ? { env: { GITHUB_SHA: process.env.WA_BUILD_SHA } } : {}) }),
    }),
  };
}

/**
 * 013: the repository's GitHub Actions secret and variable names through the `gh` CLI (names only;
 * gh never prints values). Null when gh is missing or can't read them.
 */
export function nodeGh(cwd = REPO_ROOT): GhRunner {
  const names = async (kind: 'secret' | 'variable'): Promise<string[] | null> => {
    try {
      const out = execFileSync('gh', [kind, 'list', '--json', 'name'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      return (JSON.parse(out) as { name: string }[]).map((x) => x.name);
    } catch {
      return null;
    }
  };
  return {
    hasRemote: () => {
      try {
        return /github\.com/.test(execFileSync('git', ['remote', 'get-url', 'origin'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
      } catch {
        return false;
      }
    },
    secretNames: () => names('secret'),
    variableNames: () => names('variable'),
    // 015: a variable's value (variables are configuration, not secrets; secret values are never read).
    variableValue: async (name) => {
      try {
        const out = execFileSync('gh', ['variable', 'list', '--json', 'name,value'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        return (JSON.parse(out) as { name: string; value: string }[]).find((x) => x.name === name)?.value ?? null;
      } catch {
        return undefined;
      }
    },
  };
}
