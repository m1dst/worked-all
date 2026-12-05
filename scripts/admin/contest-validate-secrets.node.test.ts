/** 023 T036: `npm run contest -- validate <file> --secrets <file>` (ADR-0024, FR-016). */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { secretFingerprint } from '@worked-all/rules-engine';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { secretContest, secretsFile } from '../../packages/rules-engine/test/helpers/secrets.js';
import { main } from '../contest.js';

const dir = mkdtempSync(join(tmpdir(), 'wa-validate-secrets-'));
const inRepo = join('scripts', 'admin', `tmp-secrets-${process.pid}.json`);
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(inRepo, { force: true });
});

async function run(...argv: string[]): Promise<{ out: string; exit: number | undefined }> {
  const lines: string[] = [];
  const log = vi.spyOn(console, 'log').mockImplementation((...x: unknown[]) => void lines.push(x.join(' ')));
  let exit: number | undefined;
  const quit = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
    exit = code;
    throw new Error('exit');
  }) as never);
  try {
    await main(['validate', ...argv]);
  } catch (e) {
    if ((e as Error).message !== 'exit') throw e;
  } finally {
    log.mockRestore();
    quit.mockRestore();
  }
  return { out: lines.join('\n'), exit };
}

describe('contest validate --secrets', () => {
  it('checks a secrets file against its contest, says where git would commit it, and never prints a rule', async () => {
    const f = secretsFile();
    const contest = secretContest(await Promise.all(f.scopes.map(async (s) => ({ scope: s.scope, fingerprint: await secretFingerprint(f.contest, s) }))));
    const contestPath = join(dir, 'secret-test.json');
    const secretsPath = join(dir, 'secret-test.secrets.json');
    writeFileSync(contestPath, JSON.stringify(contest));
    writeFileSync(secretsPath, JSON.stringify(f));

    const good = await run(contestPath, '--secrets', secretsPath);
    expect(good.exit).toBeUndefined();
    expect(good.out).toContain('secret bonuses for secret-test): every fingerprint matches');
    expect(good.out).not.toContain('SECRETS_PATH_NOT_IGNORED');
    expect(good.out).not.toMatch(/Friday at five|Nine o|Valentine/);

    writeFileSync(inRepo, JSON.stringify(f));
    expect((await run(contestPath, '--secrets', inRepo)).out).toContain('SECRETS_PATH_NOT_IGNORED');

    const changed = secretsFile();
    changed.scopes[1]!.rules[0]!.times = 3;
    writeFileSync(secretsPath, JSON.stringify(changed));
    const bad = await run(contestPath, '--secrets', secretsPath);
    expect(bad.exit).toBe(1);
    expect(bad.out).toContain('SECRETS_FINGERPRINT_MISMATCH (feb)');
  });
});
