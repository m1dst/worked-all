/** 025 T010: the dry run scores the planned contacts in memory and writes nothing (US1). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { dryRun, ROWS_PER_CONTACT } from '../../src/rerun/run.js';
import { readSource } from '../../src/rerun/source.js';
import { CONTEST, digest, expectRows, RERUN_NOW, refStore, scrabble2026, scrabbleIn, sourceFiles } from './helpers.js';
import type { Contest } from '@worked-all/rules-engine';

const PERIODS = scrabble2026.period.segments.map((s) => s.id);
const breakdownOf = (r: Awaited<ReturnType<typeof dryRun>>, call: string) =>
  r.scores.find((s) => s.callsign === call)!.boards.find((b) => b.board === 'year')!.breakdown;

describe('dryRun', () => {
  beforeEach(() => scrabbleIn('judging'));

  it("writes nothing and gives the fixture's hand-worked monthly bests", async () => {
    const before = await digest();
    const r = await dryRun(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW });
    expect(await digest()).toBe(before);
    expect(r.plan.problems).toEqual([]);
    for (const row of expectRows) {
      const period = typeof row.period === 'number' ? PERIODS[row.period - 1]! : row.period;
      expect(breakdownOf(r, row.callsign)[period], `${row.callsign} ${period}`).toBe(row.score);
    }
    expect(r.scores.find((s) => s.callsign === 'G0TST')!.boards.find((b) => b.board === 'year')!.total).toBe(295);
  });

  it('estimates the rows to write and the runs the daily budget needs', async () => {
    const r = await dryRun(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW });
    expect(r.writes.estimate).toBeGreaterThanOrEqual(Math.round(r.plan.toStore * ROWS_PER_CONTACT));
    expect(r.writes.budgetLeft).toBe(70_000);
    expect(r.writes.runs).toBe(1);
  });

  it('compares with the published results when given them', async () => {
    const r = await dryRun(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, expect: expectRows });
    expect(r.comparison).toMatchObject({ matched: expectRows.length, total: expectRows.length, differences: [] });
  });

  it('runs from a rules file for a contest not yet stored, with the current list versions (research R3)', async () => {
    // The stored contest would otherwise be another contest these contacts count in.
    await env.DB.prepare("UPDATE contests SET status = 'final' WHERE id = ?1").bind(CONTEST).run();
    const r = await dryRun(env.DB, refStore(), {
      contestId: 'scrabble-2026-draft',
      rules: { ...(scrabble2026 as unknown as Contest), id: 'scrabble-2026-draft' },
      source: await readSource(sourceFiles()),
      now: RERUN_NOW,
    });
    expect(r.plan.contest).toMatchObject({ id: 'scrabble-2026-draft', stored: false });
    expect(r.plan.problems).toEqual([]);
    expect(breakdownOf(r, 'G4AND').feb).toBe(90);
  });
});
