/** 007 T035 (US4; FR-021–FR-025): the public results endpoints. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { client, registerContest } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { JUDGING_NOW, seasonInJudging, segmentedRules, setStatus } from '../results-helpers.js';
import { playerId } from '../scoring-helpers.js';
import { makeAdjustment } from '../../src/results/adjust.js';
import { finalise } from '../../src/results/finalise.js';
import { correct } from '../../src/results/correct.js';
import { clearPublicMemo } from '../../src/public/cache.js';
import { columnOrder } from '../../src/public/boards.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';

const LATER = JUDGING_NOW + 86_400;
const get = (path: string, now = LATER) => client({ now }).get(path);

describe('results endpoints', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
  });

  it('before final: RESULTS_NOT_PUBLISHED with the status and uploads-close time', async () => {
    const r = await get('/contests/wae-2027/results', JUDGING_NOW);
    expect(r.status).toBe(404);
    expect(r.json.error).toMatchObject({ code: 'RESULTS_NOT_PUBLISHED', details: { status: 'judging', uploadsCloseAt: '2027-12-05T00:00:00.000Z' } });
    expect((await get('/contests/nope/results')).json.error.code).toBe('NOT_FOUND');
  });

  it('podiums with certificates, boards, adjustments without private notes; cached; earlier revisions', async () => {
    await makeAdjustment(env.DB, {
      contestId: 'wae-2027',
      callsign: 'M1DST',
      kind: 'points',
      board: 'overall',
      amount: -2,
      publicReason: 'Duplicate contacts',
      privateNote: 'SECRET-NOTE',
      actor: 'j',
      reason: 'r',
      now: JUDGING_NOW,
    });
    await finalise(env.DB, { contestId: 'wae-2027', actor: 'j', reason: 'r', now: JUDGING_NOW + 60 });
    const r = await get('/contests/wae-2027/results');
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('public, max-age=30');
    expect(r.json.revision).toMatchObject({ number: 1, kind: 'final', note: null });
    const overall = r.json.awards.find((a: { id: string }) => a.id === 'winner');
    expect(overall.places[0]).toMatchObject({ place: 1, shared: false });
    expect(overall.places[0].winners[0]).toMatchObject({
      callsign: expect.any(String),
      score: expect.any(Number),
      certificate: expect.stringMatching(/^[0-9A-Z]{12}$/),
    });
    expect(r.json.boards.map((b: { id: string; entrants: number }) => [b.id, b.entrants > 0])).toEqual([
      ['overall', true],
      ['swindon', true],
      ['andover', expect.any(Boolean)],
    ]);
    expect(r.json.adjustments).toEqual([
      { callsign: 'M1DST', board: 'overall', kind: 'points', effect: '−2 points', reason: 'Duplicate contacts', revision: 1 },
    ]);
    expect(JSON.stringify(r.json)).not.toContain('SECRET-NOTE');

    const t = await get('/contests/wae-2027/results/boards/overall');
    expect(t.json.revision).toBe(1);
    expect(t.json.rows.find((x: { callsign: string }) => x.callsign === 'M1DST')).toMatchObject({ adjustment: -2 });
    expect((await get('/contests/wae-2027/results/boards/nope')).status).toBe(404);
    expect((await get('/contests/wae-2027/results/boards/overall?revision=7')).status).toBe(404);

    // A hit reads at most 3 queries' worth.
    clearPublicMemo();
    await get('/contests/wae-2027/results');
    const counted = countingDb(env.DB);
    const c = client({ now: LATER });
    c.envOverrides = { DB: counted.db } as never;
    expect((await c.get('/contests/wae-2027/results')).status).toBe(200);
    expect(counted.queries()).toBeLessThanOrEqual(3);

    // A correction: revision 2 is current; revision 1 stays available.
    await makeAdjustment(env.DB, {
      contestId: 'wae-2027',
      callsign: 'G4XYZ',
      kind: 'points',
      board: 'overall',
      amount: 9,
      publicReason: 'Appeal',
      actor: 'j',
      reason: 'r',
      now: LATER,
    });
    await correct(env.DB, createD1RefStore(env.DB), { contestId: 'wae-2027', actor: 'j', reason: 'r', note: 'Appeal upheld.', now: LATER });
    const r2 = await get('/contests/wae-2027/results');
    expect(r2.json.revision).toMatchObject({ number: 2, kind: 'correction', note: 'Appeal upheld.' });
    expect(r2.json.revisions.map((x: { number: number }) => x.number)).toEqual([1, 2]);
    expect(r2.json.adjustments.map((a: { revision: number }) => a.revision)).toEqual([1, 2]);
    const old = await get('/contests/wae-2027/results/revisions/1');
    expect(old.json.revision.number).toBe(1);
    expect(old.json.adjustments).toHaveLength(1);
    expect((await get('/contests/wae-2027/results/boards/overall?revision=1')).json.revision).toBe(1);
    expect((await get('/contests/wae-2027/results/revisions/3')).status).toBe(404);
  });

  it('shared places and "not awarded"; per-segment winners; the Hall of Fame and home list the winners', async () => {
    await finalise(env.DB, { contestId: 'wae-2027', actor: 'j', reason: 'r', now: JUDGING_NOW });
    const hof = (await get('/hall-of-fame')).json;
    const site = hof.years.flatMap((y: { schemes: unknown[] }) => y.schemes).find((s: { id: string }) => s.id === 'wae-2027');
    expect(site).toMatchObject({ kind: 'site', status: 'Final', winners: expect.arrayContaining([expect.objectContaining({ table: 'Overall Winner' })]) });
    const home = (await get('/home')).json;
    expect(home.winners[0]).toMatchObject({ id: 'wae-2027', awards: expect.arrayContaining([expect.objectContaining({ title: 'Overall Winner' })]) });
    expect((await get('/home', JUDGING_NOW + 31 * 86_400)).json.winners).toEqual([]);

    // A segmented contest with one entrant: Period 1 won, Period 2 not awarded. Its rules list the
    // whole-contest award first; it is shown last (owner, 2026-12-13).
    await registerContest(
      {
        ...segmentedRules,
        leaderboards: [...segmentedRules.leaderboards, { ...segmentedRules.leaderboards[0]!, id: 'all', title: 'The year', segment: undefined }],
        awards: [{ id: 'overall', title: 'Overall winner', leaderboard: 'all', places: 1 }, ...segmentedRules.awards],
      },
      'open',
    );
    const pid = await playerId('G4OED');
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES ('seg-2027', ?1, 'active', 0, 'entrant', 0)",
      ).bind(pid),
      env.DB.prepare(
        "INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at) VALUES ('seg-2027', 'p1', ?1, 5, 5, 5, 1, NULL, '{}', '[]', '{}', 'x', 'h', 0)",
      ).bind(pid),
      env.DB.prepare(
        "INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at) VALUES ('seg-2027', 'all', ?1, 5, 5, 5, 1, NULL, '{}', '[]', '{}', 'x', 'h', 0)",
      ).bind(pid),
    ]);
    await setStatus('seg-2027', 'judging');
    await finalise(env.DB, { contestId: 'seg-2027', actor: 'j', reason: 'r', now: JUDGING_NOW });
    const seg = (await get('/contests/seg-2027/results')).json;
    expect(seg.segments).toEqual([
      { id: 'p1', title: 'Period 1', winners: [{ award: 'Period 1 winner', callsign: 'G4OED' }] },
      { id: 'p2', title: 'Period 2', winners: [] },
    ]);
    expect(seg.awards.find((a: { id: string }) => a.id === 'p2-winner').places).toEqual([{ place: 1, shared: false, winners: [] }]);
    expect(seg.awards.map((a: { id: string }) => a.id)).toEqual(['p1-winner', 'p2-winner', 'overall']);
    const segHof = (await get('/hall-of-fame')).json.years.flatMap((y: { schemes: unknown[] }) => y.schemes).find((x: { id: string }) => x.id === 'seg-2027');
    expect(segHof.winners.map((w: { table: string; whole: boolean }) => [w.table, w.whole])).toEqual([
      ['Period 1 winner', false],
      ['Overall winner', true],
    ]);
    const segHome = (await get('/home')).json.winners.find((w: { id: string }) => w.id === 'seg-2027');
    expect(segHome.awards).toEqual([
      { title: 'Period 1 winner', callsigns: ['G4OED'], flags: [null], whole: false },
      { title: 'Overall winner', callsigns: ['G4OED'], flags: [null], whole: true },
    ]);
  });
});

describe('a period table lists only those who took part (owner, 2026-12-13)', () => {
  beforeEach(async () => {
    await resetDb();
    await seasonInJudging();
  });

  it('leaves out a zero row on a period table, live and final, and in its count; the whole tables keep everyone', async () => {
    await registerContest(
      {
        ...segmentedRules,
        leaderboards: [...segmentedRules.leaderboards, { ...segmentedRules.leaderboards[0]!, id: 'all', title: 'The year', segment: undefined }],
      },
      'open',
    );
    const score = (pid: number, board: string, total: number, breakdown: Record<string, number>) =>
      env.DB.prepare(
        "INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at) VALUES ('seg-2027', ?2, ?1, ?3, ?3, ?3, 1, NULL, ?4, '[]', '{}', 'x', 'h', 0)",
      ).bind(pid, board, total, JSON.stringify(breakdown));
    const [g, m] = [await playerId('G4OED'), await playerId('M1DST')];
    await env.DB.batch([
      ...[g, m].map((pid) =>
        env.DB.prepare(
          "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES ('seg-2027', ?1, 'active', 0, 'entrant', 0)",
        ).bind(pid),
      ),
      score(g, 'p1', 5, { CW: 5 }),
      score(g, 'p2', 3, { CW: 3 }),
      score(g, 'all', 8, { CW: 8 }),
      score(m, 'p1', 4, { CW: 4 }),
      score(m, 'p2', 0, { CW: 0 }),
      score(m, 'all', 4, { CW: 4 }),
    ]);
    const calls = (rows: { callsign: string }[]) => rows.map((r) => r.callsign);
    expect(calls((await get('/contests/seg-2027/boards/p2')).json.rows)).toEqual(['G4OED']);
    expect(calls((await get('/contests/seg-2027/boards/p1')).json.rows)).toEqual(['G4OED', 'M1DST']);
    expect(calls((await get('/contests/seg-2027/boards/all')).json.rows)).toEqual(['G4OED', 'M1DST']);
    // The contest page's leaderboard cards count the same people as each table (owner, 2026-12-13).
    const cards = async () =>
      Object.fromEntries(((await get('/contests/seg-2027')).json.boards as { id: string; entrants: number }[]).map((b) => [b.id, b.entrants]));
    expect(await cards()).toEqual({ p1: 2, p2: 1, all: 2 });

    await setStatus('seg-2027', 'judging');
    await finalise(env.DB, { contestId: 'seg-2027', actor: 'j', reason: 'r', now: JUDGING_NOW });
    clearPublicMemo();
    expect(calls((await get('/contests/seg-2027/boards/p2')).json.rows)).toEqual(['G4OED']);
    expect(calls((await get('/contests/seg-2027/results/boards/p2')).json.rows)).toEqual(['G4OED']);
    expect(calls((await get('/contests/seg-2027/results/boards/all')).json.rows)).toEqual(['G4OED', 'M1DST']);
    const boards = (await get('/contests/seg-2027/results')).json.boards as { id: string; entrants: number }[];
    // Month columns in the periods' order, not alphabetically.
    expect(columnOrder({ period: { segments: [{ id: 'jan' }, { id: 'feb' }, { id: 'mar' }] } } as never, ['mar', 'CW', 'feb', 'jan', 'apr'])).toEqual([
      'jan',
      'feb',
      'mar',
      'CW',
      'apr',
    ]);
    expect(Object.fromEntries(boards.map((b) => [b.id, b.entrants]))).toEqual({ p1: 2, p2: 1, all: 2 });
    expect(await cards()).toEqual({ p1: 2, p2: 1, all: 2 });
  });
});

describe('results with ties', () => {
  it('shows a shared place', async () => {
    await resetDb();
    const { tiedAwardsContest } = await import('../results-helpers.js');
    await tiedAwardsContest();
    await finalise(env.DB, { contestId: 'tied-2027', actor: 'j', reason: 'r', now: JUDGING_NOW });
    const r = (await get('/contests/tied-2027/results')).json;
    const silver = r.awards.find((a: { id: string }) => a.id === 'silver');
    expect(silver.places[0]).toMatchObject({ place: 1, shared: true });
    expect(silver.places[0].winners.map((w: { callsign: string }) => w.callsign).sort()).toEqual(['G4BBB', 'G4CCC']);
  });
});
