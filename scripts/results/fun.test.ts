/** 026 T010 (US1; contracts/cli.md): `results fun <contest>` previews the fun awards and writes nothing. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { readSource } from '../../apps/worker/src/rerun/source.js';
import { runImport } from '../../apps/worker/src/rerun/run.js';
import { CONTEST, digest, RERUN_NOW, refStore, scrabbleIn, sourceFiles } from '../../apps/worker/test/rerun/helpers.js';
import { writes } from '../admin/dispatch.js';
import { isWrite, parseArgs, runCommand, type CommandContext } from './commands.js';

const ctx = (over: Partial<CommandContext> = {}): CommandContext => ({ db: env.DB, now: RERUN_NOW + 3600, actor: 'tester', ...over });
const run = (...argv: string[]) => runCommand(ctx(), argv);

describe('results fun (preview)', () => {
  beforeEach(async () => {
    await scrabbleIn('judging');
    await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
  });

  it('prints the settings and one line per kind, in order, and writes nothing', async () => {
    const before = await digest();
    const r = await run('fun', CONTEST);
    expect(await digest()).toBe(before);
    expect(r.code).toBe(0);
    const lines = r.text.split('\n');
    expect(lines[0]).toBe(`Fun awards for ${CONTEST}: off (switch them on with: results fun ${CONTEST} on --reason "…")`);
    expect(lines.slice(1)).toHaveLength(17);
    expect(lines[1]).toMatch(/^THE GRINDER\s+G0TST\s+\d+ QSOs/);
    expect(lines.at(-1)).toMatch(/^WORDSMITH\s/);
    expect(r.text).toMatch(/ISLAND HOPPER\s+not given: no contact carries an IOTA reference/);
  });

  it('shows runners-up, and joint winners together', async () => {
    const r = await run('fun', CONTEST);
    expect(r.text).toMatch(/THE GRINDER .* runner-up [A-Z0-9]+ \(\d+\)/);
  });

  it('--json prints the preview object', async () => {
    const r = await run('fun', CONTEST, '--json');
    expect(r.json).toMatchObject({ contestId: CONTEST, enabled: false, leftOut: [], entrants: 3 });
    expect((r.json as { kinds: unknown[] }).kinds).toHaveLength(17);
  });

  it('refuses an unknown contest (1), and a missing one is a usage error (2)', async () => {
    expect((await run('fun', 'nope')).code).toBe(1);
    expect((await run('fun')).code).toBe(2);
  });
});

describe('results fun with no scoring entrants', () => {
  it('is refused', async () => {
    await scrabbleIn('judging');
    const r = await run('fun', CONTEST);
    expect(r.code).toBe(1);
    expect(r.text).toBe(`${CONTEST} has no entrants with scores yet.`);
  });
});

describe('results fun: writes', () => {
  it('a bare preview never asks; on and off write', () => {
    expect(isWrite(parseArgs(['fun', CONTEST]))).toBe(false);
    expect(isWrite(parseArgs(['fun', CONTEST, 'on', '--reason', 'r']))).toBe(true);
    expect(isWrite(parseArgs(['fun', CONTEST, 'off', '--reason', 'r']))).toBe(true);
    expect(isWrite(parseArgs(['finalise', CONTEST]))).toBe(true);
    expect(isWrite(parseArgs(['awards', CONTEST]))).toBe(false);
    expect(writes('results', 'fun', [CONTEST])).toBe(false);
    expect(writes('results', 'fun', [CONTEST, 'on', '--reason', 'r'])).toBe(true);
    expect(writes('results', 'finalise', [CONTEST])).toBe(true);
  });
});
