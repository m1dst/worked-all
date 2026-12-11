/**
 * 025 T016/T024: `admin contest rerun` (contracts/cli.md). The dry run reports and writes nothing;
 * exit codes 0 (no problem), 1 (blocking problem), 2 (usage), 3 (published results differ),
 * 4 (stopped for the daily write budget).
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { CONTEST, digest, expectRows, RERUN_NOW, scrabble2026, scrabbleIn, sourceFiles } from '../../apps/worker/test/rerun/helpers.js';
import { UsageError } from './args.js';
import { writes } from './dispatch.js';
import { contestRerun } from './rerun.js';
import { adminContext, memFiles } from './test-helpers.js';

function files(extra: Record<string, string> = {}) {
  const f = sourceFiles();
  return memFiles({
    'data/private/rerun/entrants.json': f.entrants,
    ...Object.fromEntries(Object.entries(f.logs).map(([n, t]) => [`data/private/rerun/${n}`, t])),
    'data/private/league.json': JSON.stringify(expectRows),
    'data/private/rules.json': JSON.stringify({ ...scrabble2026, id: 'scrabble-2026-next' }),
    ...extra,
  });
}
const run = (argv: string[], over: Parameters<typeof adminContext>[1] = {}) => contestRerun(adminContext(RERUN_NOW, { files: files(), ...over }), argv);

describe('contest rerun --dry-run', () => {
  beforeEach(() => scrabbleIn('judging'));

  it('prints the report and writes nothing', async () => {
    const before = await digest();
    const r = await run([CONTEST, '--from', 'data/private/rerun', '--dry-run', '--expect', 'data/private/league.json']);
    expect(r.code, r.text).toBe(0);
    expect(await digest()).toBe(before);
    expect(r.text).toMatch(/^Re-run of scrabble-2026 \(.+\), judging, from data\/private\/rerun \(dry run\)/);
    expect(r.text).toMatch(/Entrants: 3 \(3 new records, 0 existing accounts\), all eligible/);
    expect(r.text).toMatch(/ {2}G0TST +new +SWINDON +8 contacts, 1 refused \(OUTSIDE_OPEN_CONTESTS 1\)/);
    expect(r.text).toMatch(/Logs without an entrant: none\. {2}Entrants without a log: none\./);
    expect(r.text).toMatch(/Other contests these contacts count for: none\./);
    expect(r.text).toMatch(/Writes: about [\d,]+ rows; today's budget left 70,000, so 1 run \(UTC day\)/);
    expect(r.text).toMatch(/G0TST +39 +22 +- +54 .* 295/);
    expect(r.text).toMatch(/Published results \(league\.json\): 10 of 10 match\./);
    expect(r.text).toMatch(/Nothing was written \(dry run\)\.$/);
  });

  it('gives the same fields with --json', async () => {
    const r = await run([CONTEST, '--from', 'data/private/rerun', '--dry-run', '--json']);
    expect(r.json).toMatchObject({ contest: { id: CONTEST, status: 'judging' }, dryRun: true, problems: [], totals: { toStore: expect.any(Number) } });
  });

  it('exits 1 on a blocking problem and 3 when the published results differ', async () => {
    const bad = await run([CONTEST, '--from', 'data/private/rerun', '--dry-run'], { files: files({ 'data/private/rerun/log-M0NEW.adi': '' }) });
    expect(bad.code).toBe(1);
    expect(bad.text).toMatch(/UNMATCHED_FILES/);
    const differs = await run([CONTEST, '--from', 'data/private/rerun', '--dry-run', '--expect', 'data/private/other.json'], {
      files: files({ 'data/private/other.json': JSON.stringify([{ callsign: 'G0TST', period: 'jan', score: 40 }]) }),
    });
    expect(differs.code).toBe(3);
    expect(differs.text).toMatch(/G0TST +jan +published 40, site 39/);
  });

  it('runs from --rules for a contest not yet registered', async () => {
    await env.DB.prepare("UPDATE contests SET status = 'final' WHERE id = ?1").bind(CONTEST).run();
    const r = await run(['--rules', 'data/private/rules.json', '--from', 'data/private/rerun', '--dry-run']);
    expect(r.code, r.text).toBe(0);
    expect(r.text).toMatch(/^Re-run of scrabble-2026-next \(.+\), not registered yet/);
  });

  it('is not a write for the live-database question when it is a dry run', () => {
    expect(writes('contest', 'rerun', ['scrabble-2026', '--dry-run'])).toBe(false);
    expect(writes('contest', 'rerun', ['scrabble-2026'])).toBe(true);
  });

  it('needs --from, and --rules only with --dry-run', async () => {
    await expect(run([CONTEST, '--dry-run'])).rejects.toThrow(UsageError);
    await expect(run(['--rules', 'data/private/rules.json', '--from', 'data/private/rerun', '--reason', 'r'])).rejects.toThrow(/--rules is for a dry run/);
  });
});
