/** 034 T015 (US1; contracts/cli.md): `results detail` — a dry run by default; --apply needs --reason; exit codes. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { readSource } from '../../apps/worker/src/rerun/source.js';
import { runImport } from '../../apps/worker/src/rerun/run.js';
import { finalise } from '../../apps/worker/src/results/finalise.js';
import { CONTEST, RERUN_NOW, refStore, scrabbleIn, sourceFiles } from '../../apps/worker/test/rerun/helpers.js';
import { writes } from '../admin/dispatch.js';
import { isWrite, parseArgs, runCommand, type CommandContext } from './commands.js';

const NOW = RERUN_NOW + 3600;
const ctx = (over: Partial<CommandContext> = {}): CommandContext => ({ db: env.DB, now: NOW + 60, actor: 'tester', ...over });
const run = (...argv: string[]) => runCommand(ctx(), argv);
const missing = async () =>
  (await env.DB.prepare('SELECT COUNT(*) AS n FROM scores WHERE contest_id = ?1 AND detail_json IS NULL AND board <> ?2')
    .bind(CONTEST, 'year')
    .first<{ n: number }>())!.n;

describe('results detail', () => {
  beforeEach(async () => {
    await scrabbleIn('judging');
    await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    await env.DB.batch([
      env.DB.prepare('UPDATE scores SET detail_json = NULL WHERE contest_id = ?1').bind(CONTEST),
      env.DB.prepare('UPDATE result_rows SET detail_json = NULL WHERE contest_id = ?1').bind(CONTEST),
    ]);
  });

  it('a dry run counts what it would fill and writes nothing', async () => {
    const before = await missing();
    const r = await run('detail', CONTEST);
    expect(r.code).toBe(0);
    expect(r.text).toMatch(new RegExp(`^${CONTEST}: \\d+ period score\\(s\\) to fill, \\d+ result row\\(s\\) to fill \\(revision 1\\)`));
    expect(r.text).toContain('Dry run: nothing was written.');
    expect(await missing()).toBe(before);
  });

  it('--apply fills them, audits once, and a second run has nothing to fill', async () => {
    const r = await run('detail', CONTEST, '--apply', '--reason', 'show the month detail');
    expect(r.code).toBe(0);
    expect(await missing()).toBe(0);
    const audits = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'results.detail'").first<{ n: number }>();
    expect(audits!.n).toBe(1);
    const again = await run('detail', CONTEST);
    expect(again.text).toMatch(/: 0 period score\(s\) to fill, 0 result row\(s\) to fill/);
  });

  it('usage errors (2) and an unknown contest (1)', async () => {
    expect((await run('detail')).code).toBe(2);
    expect((await run('detail', CONTEST, '--all')).code).toBe(2);
    expect((await run('detail', CONTEST, '--apply')).code).toBe(2);
    expect((await run('detail', 'nope')).code).toBe(1);
  });

  it('only --apply counts as a write', () => {
    expect(isWrite(parseArgs(['detail', CONTEST]))).toBe(false);
    expect(isWrite(parseArgs(['detail', CONTEST, '--apply', '--reason', 'r']))).toBe(true);
    expect(writes('results', 'detail', [CONTEST])).toBe(false);
    expect(writes('results', 'detail', [CONTEST, '--apply', '--reason', 'r'])).toBe(true);
  });
});
