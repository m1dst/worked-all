/**
 * 028 T020 (US2; FR-009–FR-011, SC-004): the flag beside each entrant's callsign, from their
 * entry's home country, in the leaderboard, entrant, results, award, segment, fun-award and Hall of
 * Fame views; absent where the entrant has no home country; no extra statements.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Contest } from '@worked-all/rules-engine';
import { boardView } from '../../src/public/boards.js';
import { clearPublicMemo } from '../../src/public/cache.js';
import { entrantView } from '../../src/public/entrant.js';
import { hallOfFameView } from '../../src/public/hall-of-fame.js';
import { resultsBoardView, resultsView } from '../../src/public/results.js';
import { getContest } from '../../src/contests/store.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { registerAs } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { NOW, playerId, setupWae } from '../scoring-helpers.js';

const db = () => env.DB;
/** Callsign → home entity as the score writer would store it (GI → the Union flag, owner's choice). */
const PEOPLE = [
  ['G4AAA', 'G'],
  ['GM4BBB', 'GM'],
  ['GI4CCC', 'GI'],
  ['G4DDD', null],
] as const;
const WANT = { G4AAA: 'gb-eng', GM4BBB: 'gb-sct', GI4CCC: 'gb', G4DDD: undefined } as Record<string, string | undefined>;

async function setUp() {
  await setupWae(PEOPLE.map(([c]) => c));
  for (const [i, [call, home]] of PEOPLE.entries()) {
    await registerAs(call, { now: NOW });
    const pid = await playerId(call);
    await db().batch([
      db()
        .prepare(
          "INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at, home_entity) VALUES ('wae-2027', ?1, 'active', 0, 'entrant', 0, ?2)",
        )
        .bind(pid, home),
      db()
        .prepare(
          `INSERT INTO scores (contest_id, board, player_id, total, entities, credits, reached_at, completed_at, breakdown_json, bonuses_json, versions_json, engine_version, rules_hash, computed_at)
           VALUES ('wae-2027', 'overall', ?1, ?2, ?2, ?2, ?3, NULL, '{}', '[]', '{}', 'x', 'h', 0)`,
        )
        .bind(pid, 40 - i, 1000 + i),
    ]);
  }
}

/** Publishes revision 1 with every entrant in the table, an award (two places), and a fun award. */
async function publish() {
  const stmts = [
    db().prepare(
      "INSERT INTO result_revisions (contest_id, revision, kind, published_at, published_by, reason, versions_json, engine_version, rules_hash) VALUES ('wae-2027', 1, 'final', 0, 'test', 'test', '{}', 'x', 'h')",
    ),
    db().prepare("UPDATE contests SET status = 'final' WHERE id = 'wae-2027'"),
  ];
  for (const [i, [call]] of PEOPLE.entries()) {
    const pid = await playerId(call);
    stmts.push(
      db()
        .prepare(
          "INSERT INTO result_rows (contest_id, revision, board, player_id, rank, callsign, grp, total, breakdown_json, bonuses_json) VALUES ('wae-2027', 1, 'overall', ?1, ?2, ?3, NULL, ?4, '{}', '[]')",
        )
        .bind(pid, i + 1, call, 40 - i),
      db()
        .prepare(
          "INSERT INTO award_results (contest_id, revision, award_id, place, seq, title, board, segment, player_id, callsign, score) VALUES ('wae-2027', 1, 'winner', ?1, 0, 'Winner', 'overall', 'q1', ?2, ?3, ?4)",
        )
        .bind(i + 1, pid, call, 40 - i),
      db()
        .prepare(
          "INSERT INTO fun_award_results (contest_id, revision, kind, seq, player_id, callsign, measure, figure, joint) VALUES ('wae-2027', 1, 'grinder', ?1, ?2, ?3, 5, '5 QSOs', 1)",
        )
        .bind(i, pid, call),
    );
  }
  await db().batch(stmts);
}

const flagsOf = (rows: { callsign: string; flag?: string }[]) => Object.fromEntries(rows.map((r) => [r.callsign, r.flag]));

beforeEach(async () => {
  await resetDb();
  clearPublicMemo();
  await setUp();
});

describe('live views', () => {
  it('the leaderboard rows carry each entrant flag; none without a home country', async () => {
    const v = (await boardView(db(), 'wae-2027', 'overall'))!;
    expect(flagsOf(v.rows)).toEqual(WANT);
    expect('flag' in v.rows.find((r) => r.callsign === 'G4DDD')!).toBe(false);
  });

  it('the entrant view carries the flag', async () => {
    const store = createD1RefStore(db());
    expect((await entrantView(db(), store, 'wae-2027', 'GI4CCC', NOW))!.flag).toBe('gb');
    expect('flag' in (await entrantView(db(), store, 'wae-2027', 'G4DDD', NOW))!).toBe(false);
  });
});

describe('published results', () => {
  beforeEach(publish);

  it('the final leaderboard and the results table carry flags', async () => {
    expect(flagsOf((await boardView(db(), 'wae-2027', 'overall'))!.rows)).toEqual(WANT);
    const { contest } = (await getContest(db(), 'wae-2027'))!;
    expect(flagsOf((await resultsBoardView(db(), 'wae-2027', contest, 'overall'))!.rows)).toEqual(WANT);
  });

  it('award, segment and fun-award winners carry flags', async () => {
    const { contest: base } = (await getContest(db(), 'wae-2027'))!;
    const contest = { ...base, period: { ...base.period, segments: [{ id: 'q1', title: 'Q1', start: base.period.start, end: base.period.end }] } } as Contest;
    const v = (await resultsView(db(), 'wae-2027', contest, 'WAE', 'final'))!;
    const winner = v.awards.find((a) => a.id === 'winner')!;
    expect(flagsOf(winner.places.flatMap((p) => p.winners))).toEqual(WANT);
    expect(v.segments[0]!.winners).toEqual([{ award: 'Winner', callsign: 'G4AAA', flag: 'gb-eng' }]);
    expect(flagsOf(v.funAwards[0]!.winners)).toEqual(WANT);
  });

  it('Hall of Fame site winners carry flags parallel to their callsigns', async () => {
    const hof = await hallOfFameView(db(), createD1RefStore(db()), NOW);
    const site = hof.years.flatMap((y) => y.schemes).find((s) => s.kind === 'site' && s.id === 'wae-2027')!;
    expect(site.winners).toEqual([{ table: 'Winner', callsigns: ['G4AAA'], flags: ['gb-eng'], whole: false }]);
  });

  it('Hall of Fame archived winners carry flags from their callsigns (owner, 2026-12-13)', async () => {
    await db().batch([
      db().prepare(
        "INSERT INTO archive_schemes (id, title, year, imported_at, imported_by, reason) VALUES ('wac-2015', 'WAC 2015', 2015, 0, 'organiser:t', 'r')",
      ),
      db().prepare("INSERT INTO archive_tables (scheme_id, position, title, columns_json) VALUES ('wac-2015', 0, 'Overall', '[]')"),
      ...['GM0ZAA', 'G0ZAB', 'ZZ9ZZZ'].map((call, i) =>
        db()
          .prepare(
            "INSERT INTO archive_rows (scheme_id, table_position, row, place, callsign, score, extra_json) VALUES ('wac-2015', 0, ?1, 1, ?2, '10', '[]')",
          )
          .bind(i, call),
      ),
    ]);
    const hof = await hallOfFameView(db(), createD1RefStore(db()), NOW);
    const archived = hof.years.flatMap((y) => y.schemes).find((s) => s.id === 'wac-2015')!;
    expect(archived.winners).toEqual([{ table: 'Overall', callsigns: ['GM0ZAA', 'G0ZAB', 'ZZ9ZZZ'], flags: ['gb-sct', 'gb-eng', null] }]);
  });
});

describe('statements', () => {
  it('each view makes the same number of statements as before flags', async () => {
    await publish();
    const { contest } = (await getContest(db(), 'wae-2027'))!;
    const count = async (f: (d: D1Database) => Promise<unknown>) => {
      const c = countingDb(db());
      await f(c.db);
      return c.queries();
    };
    expect({
      board: await count((d) => boardView(d, 'wae-2027', 'overall')),
      entrant: await count((d) => entrantView(d, createD1RefStore(d), 'wae-2027', 'G4AAA', NOW)),
      results: await count((d) => resultsView(d, 'wae-2027', contest, 'WAE', 'final')),
      resultsBoard: await count((d) => resultsBoardView(d, 'wae-2027', contest, 'overall')),
      hallOfFame: await count((d) => hallOfFameView(d, createD1RefStore(d), NOW)),
    }).toEqual(BEFORE);
  });
});

/**
 * Measured on the code before 028's callsign flags (T020). The entrant view's 21 became 20 when a
 * cold isolate began reading a country table with its version row in one query.
 */
const BEFORE = { board: 3, entrant: 20, results: 2, resultsBoard: 3, hallOfFame: 1 };
