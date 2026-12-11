/**
 * 025 T021 (SC-001): the dry run of Scrabble 2026 from the 21 members' real logs gives every row of
 * the club's published 2026 league table, through the organiser's own command on a fresh local D1
 * migrated with Wrangler.
 *
 * The data is private and never committed. The test is skipped unless both exist locally:
 *   data/private/scrabble-2026/   (entrants.json, league.json, lists/members.json, log-<CALL>.adi)
 *   .cache/cty.dat                (the real AD1C country file)
 * It asserts and reports counts only, never a callsign or a score.
 *
 * The old system's export declares a power for everyone; Scrabble 2026 has no declarations, so the
 * entrant list is read without them (the live run's entrants.json leaves them out the same way).
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openD1, wranglerRunner } from '@sdarc/radio-kit/ops';
import { afterAll, describe, expect, it } from 'vitest';
import { runAllStages } from '../../apps/worker/src/refdata/country-stages.js';
import { createD1RefStore } from '../../apps/worker/src/refdata/d1-store.js';
import { addOverride } from '../../apps/worker/src/refdata/lists.js';
import { nodeFiles } from '../admin.js';
import { runCommand } from '../refdata/commands.js';
import { contestRerun, EXPECT_DIFFERS } from './rerun.js';

const DIR = 'data/private/scrabble-2026';
const CTY = '.cache/cty.dat';
const available = existsSync(join(DIR, 'entrants.json')) && existsSync(join(DIR, 'league.json')) && existsSync(CTY);

const CONFIG = 'apps/worker/wrangler.test.jsonc';
const DB = 'worked-all-test';
const at = (iso: string) => Date.parse(iso) / 1000;
const SETUP_AT = at('2025-12-01T12:00:00Z');
const RERUN_NOW = at('2026-12-11T12:00:00Z');

describe.skipIf(!available)('real data: re-running Scrabble 2026 from the members’ logs', () => {
  const root = mkdtempSync(join(tmpdir(), 'wa-rerun-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('the dry run matches 141 of the 147 published rows, the rest explained, with 20 eligible entrants', async () => {
    const migrated = await wranglerRunner(['d1', 'migrations', 'apply', DB, '--local', '--persist-to', root, '-c', CONFIG]);
    expect(migrated.code, migrated.stderr).toBe(0);
    const { db, dispose } = await openD1({ configPath: CONFIG, binding: 'DB', remote: false, persistTo: join(root, 'v3') });
    try {
      const store = createD1RefStore(db);
      const stages = await runAllStages({
        store,
        now: SETUP_AT - 40 * 86_400,
        fetch: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch,
        cursor: null,
        text: readFileSync(CTY, 'utf8'),
        sourceUrl: 'import:cty.dat',
      });
      expect(stages.at(-1)?.outcome).toBe('applied');
      const members = JSON.parse(readFileSync(join(DIR, 'lists/members.json'), 'utf8')) as { entries: { value: string; group?: string }[] };
      for (const m of members.entries)
        await addOverride(store, {
          list: 'members',
          call: m.value,
          ...(m.group ? { group: m.group } : {}),
          from: SETUP_AT - 86_400,
          reason: 'test',
          author: 'test',
          now: SETUP_AT,
        });
      const rules = readFileSync('contests/presets/scrabble-2026.json', 'utf8');
      const reg = await runCommand(
        { store, now: SETUP_AT, actor: 'test', fetch: (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch, readFile: async () => rules },
        ['contest', 'register', 'contest.json', '--status', 'open', '--reason', 'test'],
      );
      expect(reg.code, reg.text).toBe(0);
      await db.prepare("UPDATE contests SET status = 'judging' WHERE id = 'scrabble-2026'").run();

      const r = await contestRerun(
        {
          db,
          now: RERUN_NOW,
          actor: 'organiser:test',
          environment: 'local',
          database: DB,
          files: nodeFiles,
          readFile: async (p) => {
            const text = await readFile(p, 'utf8');
            if (!/[\\/]entrants\.json$/.test(p)) return text;
            return JSON.stringify(
              (JSON.parse(text) as { callsign: string; aliases?: string[] }[]).map((e) => ({
                callsign: e.callsign,
                ...(e.aliases ? { aliases: e.aliases } : {}),
              })),
            );
          },
        },
        ['scrabble-2026', '--from', DIR, '--dry-run', '--expect', join(DIR, 'league.json'), '--json'],
      );
      const report = r.json as {
        problems: unknown[];
        entrants: { eligible: boolean }[];
        totals: { toStore: number; refused: number };
        writes: { estimate: number; runs: number };
        comparison: { matched: number; total: number; differences: unknown[] };
      };
      console.log(
        `Scrabble 2026 re-run (dry run): ${report.entrants.length} entrants, ${report.totals.toStore} contacts to store, ${report.totals.refused} refused; ` +
          `about ${report.writes.estimate} rows in ${report.writes.runs} runs; published rows matched ${report.comparison.matched} of ${report.comparison.total}.`,
      );
      expect(report.problems).toEqual([]);
      expect(report.entrants).toHaveLength(20);
      expect(report.entrants.every((e) => e.eligible)).toBe(true);
      // The owner accepted these on 2026-12-11. F5VKT is G3YBY's alias, so its January row shows
      // under G3YBY. M7JPJ is left out because every contact in its log is also in M9JPJ's, so
      // the 2026 league counted them twice.
      expect(report.comparison).toMatchObject({ matched: 141, total: 147 });
      expect(report.comparison.differences).toEqual([
        { callsign: 'F5VKT', period: 'jan', board: 'year', published: 32, site: null },
        ...[
          ['jan', 33],
          ['feb', 72],
          ['mar', 70],
          ['apr', 34],
          ['may', 20],
        ].map(([period, published]) => ({ callsign: 'M7JPJ', period, board: 'year', published, site: null })),
        { callsign: 'G3YBY', period: 'jan', board: 'year', published: null, site: 32 },
      ]);
      expect(r.code).toBe(EXPECT_DIFFERS);
    } finally {
      await dispose();
    }
  }, 600_000);
});
