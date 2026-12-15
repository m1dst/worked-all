/**
 * 034 T011, T021 (US1, US2; contracts/http.md): period tables carry each row's detail and the
 * period's bonuses — live from `scores`, final from the revision's `result_rows` — with the
 * period's name left off bonus names; whole-contest boards and NULL detail carry none; no extra
 * statements.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { periodBonuses, type Contest } from '@worked-all/rules-engine';
import { boardView } from '../../src/public/boards.js';
import { clearPublicMemo } from '../../src/public/cache.js';
import { resultsBoardView } from '../../src/public/results.js';
import { finalise } from '../../src/results/finalise.js';
import { readSource } from '../../src/rerun/source.js';
import { runImport } from '../../src/rerun/run.js';
import { countingDb } from '../helpers.js';
import { CONTEST, RERUN_NOW, refStore, scrabble2026, scrabbleIn, sourceFiles } from '../rerun/helpers.js';

const contest = scrabble2026 as unknown as Contest;
const NOW = RERUN_NOW + 3600;

interface Detail {
  contacts: number;
  bonuses?: Record<string, number>;
  best?: { call: string; points: number; times?: number; label?: string; flag?: string };
}
type Row = { callsign: string; detail?: Detail };

const stored = async (table: 'scores' | 'result_rows', board: string) =>
  new Map(
    (
      await env.DB.prepare(`SELECT p.callsign, t.detail_json FROM ${table} t JOIN players p ON p.id = t.player_id WHERE t.contest_id = ?1 AND t.board = ?2`)
        .bind(CONTEST, board)
        .all<{ callsign: string; detail_json: string | null }>()
    ).results.map((r) => [r.callsign, r.detail_json ? (JSON.parse(r.detail_json) as Detail) : null]),
  );

/** The public shape of a stored detail (contracts/http.md): the month left off the bonus name. */
const shown = (d: Detail): Detail => ({
  ...d,
  ...(d.best ? { best: { ...d.best, ...(d.best.label ? { label: d.best.label.replace(/^January:\s*/, '') } : {}) } } : {}),
});

beforeEach(async () => {
  clearPublicMemo();
  await scrabbleIn('judging');
  await runImport(env.DB, refStore(), { contestId: CONTEST, source: await readSource(sourceFiles()), now: RERUN_NOW, organiser: 'test', reason: 'r' });
});

describe('a period table', () => {
  it('live: each row carries its stored detail, and the board its bonuses', async () => {
    const v = (await boardView(env.DB, CONTEST, 'jan'))!;
    const want = await stored('scores', 'jan');
    expect(v.rows.length).toBeGreaterThan(0);
    for (const r of v.rows as Row[]) expect(r.detail, r.callsign).toEqual(shown(want.get(r.callsign)!));
    expect((v.board as { bonuses?: unknown }).bonuses).toEqual({ kind: 'listed', items: periodBonuses(contest, 'jan') });
  });

  it('final: the board and the results table read the revision’s rows', async () => {
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    const want = await stored('result_rows', 'jan');
    clearPublicMemo();
    for (const v of [(await boardView(env.DB, CONTEST, 'jan'))!, (await resultsBoardView(env.DB, CONTEST, contest, 'jan'))!]) {
      for (const r of v.rows as Row[]) expect(r.detail, r.callsign).toEqual(shown(want.get(r.callsign)!));
      expect((v.board as { bonuses?: unknown }).bonuses).toEqual({ kind: 'listed', items: periodBonuses(contest, 'jan') });
    }
  });

  it('a row with no stored detail has no detail field', async () => {
    await env.DB.prepare("UPDATE scores SET detail_json = NULL WHERE contest_id = ?1 AND board = 'jan'").bind(CONTEST).run();
    for (const r of (await boardView(env.DB, CONTEST, 'jan'))!.rows) expect('detail' in r).toBe(false);
  });

  it('the whole-contest table is unchanged: no detail, no bonuses (FR-010)', async () => {
    const v = (await boardView(env.DB, CONTEST, 'year'))!;
    for (const r of v.rows) expect('detail' in r).toBe(false);
    expect('bonuses' in v.board).toBe(false);
  });

  it("with the country file, a best contact carries the worked station's flag (owner, 2026-12-14)", async () => {
    const plain = (await boardView(env.DB, CONTEST, 'jan'))!.rows as Row[];
    clearPublicMemo();
    const flagged = (await boardView(env.DB, CONTEST, 'jan', NOW, refStore()))!.rows as Row[];
    const bests = flagged.filter((r) => r.detail?.best);
    expect(bests.length).toBeGreaterThan(0);
    for (const r of bests) expect(r.detail!.best!.flag, r.detail!.best!.call).toMatch(/^[a-z]{2}(-[a-z]{2,3})?$/);
    // Nothing else changes, and without the store nothing is added.
    expect(flagged.map((r) => ({ ...r, detail: { ...r.detail!, best: { ...r.detail!.best!, flag: undefined } } }))).toEqual(
      plain.map((r) => ({ ...r, detail: { ...r.detail!, best: { ...r.detail!.best!, flag: undefined } } })),
    );
    for (const r of plain) expect(r.detail?.best?.flag).toBeUndefined();
  });

  it('the final results table flags best contacts the same way', async () => {
    await finalise(env.DB, { contestId: CONTEST, actor: 'tester', reason: 'r', now: NOW });
    clearPublicMemo();
    const v = (await resultsBoardView(env.DB, CONTEST, contest, 'jan', undefined, refStore()))!;
    const bests = (v.rows as Row[]).filter((r) => r.detail?.best);
    expect(bests.length).toBeGreaterThan(0);
    for (const r of bests) expect(r.detail!.best!.flag).toBeTruthy();
  });

  it('costs no extra statement: a period table reads as many as the whole-contest one', async () => {
    const count = async (board: string) => {
      clearPublicMemo();
      const c = countingDb(env.DB);
      await boardView(c.db, CONTEST, board);
      return c.queries();
    };
    expect(await count('jan')).toBe(await count('year'));
  });
});
