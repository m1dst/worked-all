/**
 * 014 T010 (AC9: "A fresh club installation via `npm run setup` works with no source edits";
 * FR-011; research R6). The repository's own code installs a club against the fake account (009's
 * harness; nothing reaches Cloudflare):
 * 1. setup with every answer as an option;
 * 2. deploy;
 * 3. doctor, finding no problem.
 *
 * Every tracked file hashes the same before and after, so an organiser edits no source. The
 * installation's state (manifest, rendered config) lives in the installation folder, never in
 * tracked files. The real installation is 013's owner step (docs/LAUNCH.md).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { deploy } from '../ops/deploy-steps.js';
import { doctor } from '../ops/doctor-checks.js';
import { fakeAccount, fakeContext, SYNTHETIC_CTY, type FakeAccount } from '../ops/fake-account.js';
import { readManifest } from '../ops/installation.js';
import { REPO_ROOT } from '../ops/product.js';
import { setup } from '../ops/setup-steps.js';

/** SHA-256 of every tracked file, by path. */
export function trackedHashes(root = REPO_ROOT): Map<string, string> {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  return new Map(
    files.map((f) => [
      f,
      createHash('sha256')
        .update(readFileSync(join(root, f)))
        .digest('hex'),
    ]),
  );
}

/** Paths whose hash differs, or that appeared or disappeared. */
export function changed(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): string[] {
  return [...new Set([...before.keys(), ...after.keys()])].filter((f) => before.get(f) !== after.get(f)).sort();
}

const fakes: FakeAccount[] = [];
afterAll(() => fakes.forEach((f) => f.dispose()));

describe('AC9: a fresh installation with no source edits', () => {
  it('changed() names an edited, added or removed file (self-check)', () => {
    const a = new Map([
      ['a.ts', '1'],
      ['b.ts', '2'],
    ]);
    expect(changed(a, a)).toEqual([]);
    expect(
      changed(
        a,
        new Map([
          ['a.ts', '9'],
          ['c.ts', '3'],
        ]),
      ),
    ).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });

  it('setup, deploy and doctor install a working site, and no tracked file changes', async () => {
    const before = trackedHashes();
    const f = fakeAccount();
    fakes.push(f);
    const c = fakeContext(f);
    const setupCode = await setup(c, [
      '--yes',
      '--installation-id',
      'fresh-club',
      '--club-name',
      'Fresh ARC',
      '--registration',
      'lists',
      '--first-contest',
      'yes',
      '--country-file',
      SYNTHETIC_CTY,
    ]);
    expect(setupCode, c.lines.join('\n')).toBe(0);
    expect(await deploy(c, ['--yes']), c.lines.join('\n')).toBe(0);
    c.lines.length = 0;
    expect(await doctor(c, []), c.lines.join('\n')).toBe(0);
    expect(c.lines.join('\n')).toMatch(/No problems found\./);

    const m = readManifest(c.root)!;
    const base = m.workerUrl!;
    const health = (await (await c.fetch(`${base}/api/v1/health`)).json()) as { ok: boolean };
    expect(health.ok).toBe(true);
    const version = (await (await c.fetch(`${base}/api/v1/version`)).json()) as { version: string };
    expect(version.version).toBe(m.lastDeploy!.version);
    const config = (await (await c.fetch(`${base}/api/v1/config`)).json()) as { clubName: string };
    expect(config.clubName).toBe('Fresh ARC');

    expect(changed(before, trackedHashes())).toEqual([]);
  }, 600_000);
});
