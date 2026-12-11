/**
 * 025: running a re-run. `dryRun` scores the planned contacts in memory with the rebuild's own
 * pipeline (map, keep the winners, reduce) and writes nothing (US1).
 */
import { listsUsed } from '@worked-all/refdata';
import { contextFrom, listsFor } from '../entries/context.js';
import { currentListVersion, type VersionsInForce } from '../refdata/contest-policy.js';
import type { RefStore } from '../refdata/d1-store.js';
import { CONTACT_COLUMNS, engineQsoOf, type ContactRow } from '../scoring/contacts.js';
import { compiledFrom, type ScoringContest } from '../scoring/contest-cache.js';
import { reduceAll } from '../scoring/finish.js';
import { UPLOAD_ROWS_PER_DAY } from '../scoring/limits.js';
import { mapForContest } from '../scoring/map-batch.js';
import { rowsWrittenToday } from '../scoring/usage.js';
import { mergeWinners, type Winners } from '../scoring/winners.js';
import { compareWithPublished, type Comparison, type EntrantScores, type PublishedRow } from './compare.js';
import { planRerun, type PlannedEntrant, type RerunInput, type RerunPlan } from './plan.js';

/**
 * Rows written per contact stored: the contact row and its index entries (research R6; measured by
 * the local rehearsal, specs/025-rerun-past-contest/research.md).
 */
export const ROWS_PER_CONTACT = 2.9;
/** Rows for each new entrant's player, entry, import and rerun_entrants rows with their indexes. */
const ROWS_PER_NEW_ENTRANT = 8;
/** Rows for each credit and score the final rebuild writes, with their indexes. */
const ROWS_PER_RESULT = 2;

export interface Writes {
  estimate: number;
  budgetLeft: number;
  /** Runs (UTC days) the daily budget needs, counting today's. */
  runs: number;
}

export interface DryRunResult {
  plan: RerunPlan;
  periods: string[];
  board: string;
  scores: EntrantScores[];
  writes: Writes;
  comparison?: Comparison;
}

/** The versions a contest not yet registered would be scored with now: the latest of each (R3). */
async function currentVersions(refStore: RefStore, plan: RerunPlan, now: number): Promise<VersionsInForce> {
  const lists: Record<string, string> = {};
  for (const name of listsUsed(plan.loaded.contest)) {
    const v = await currentListVersion(refStore, name);
    if (v) lists[name] = v;
  }
  return { country: (await refStore.latestVersion())?.id ?? null, lists, at: now };
}

export async function scoringContestFor(refStore: RefStore, plan: RerunPlan, now: number): Promise<ScoringContest> {
  const { row, contest } = plan.loaded;
  return compiledFrom(refStore, row, contest, now, plan.contest.stored ? undefined : await currentVersions(refStore, plan, now));
}

async function storedRows(db: D1Database, sc: ScoringContest, playerId: number): Promise<ContactRow[]> {
  return (
    await db
      .prepare(
        `SELECT ${CONTACT_COLUMNS} FROM contacts c WHERE c.player_id = ?1 AND c.qso_at >= ?2 AND c.qso_at < ?3
           AND NOT EXISTS (SELECT 1 FROM contact_exclusions x WHERE x.player_id = c.player_id AND x.contest_id = ?4 AND x.fingerprint = c.fingerprint)`,
      )
      .bind(playerId, sc.cc.period.start, sc.cc.period.end, sc.row.id)
      .all<ContactRow>()
  ).results;
}

/** One entrant's scores after the re-run: what is stored for them plus what the run would store. */
async function scoreEntrant(db: D1Database, sc: ScoringContest, e: PlannedEntrant, now: number) {
  const contest = sc.cc.contest;
  const stored = e.playerId === null ? [] : (await storedRows(db, sc, e.playerId)).map((r) => engineQsoOf(r, sc.row.id));
  const have = new Set(stored.map((q) => q.fingerprint));
  const contacts = [...stored, ...e.accepted.filter((a) => !have.has(a.eq.fingerprint)).map((a) => a.eq)];
  const entrant = contextFrom(
    contest,
    { playerId: e.playerId ?? 0, callsign: e.callsign, aliases: e.aliases, grp: e.group, declarations: e.declarations, firstUploadAt: e.firstContactAt },
    await listsFor(db, contest, e.callsign, now),
    now,
  );
  const winners: Winners = mergeWinners(new Map(), mapForContest(sc.cc, contacts, entrant));
  return { winners, reduced: reduceAll(sc, winners, entrant) };
}

export async function dryRun(db: D1Database, refStore: RefStore, input: RerunInput & { expect?: readonly PublishedRow[] }): Promise<DryRunResult> {
  const plan = await planRerun(db, refStore, input);
  const contest = plan.loaded?.contest;
  const periods = contest?.period.segments?.map((s) => s.id) ?? [];
  const board = contest?.leaderboards[0]?.id ?? '';
  const scores: EntrantScores[] = [];
  let results = 0;
  if (plan.loaded) {
    const sc = await scoringContestFor(refStore, plan, input.now);
    for (const e of plan.entrants) {
      if (!e.eligible) continue;
      const { winners, reduced } = await scoreEntrant(db, sc, e, input.now);
      results += winners.size + reduced.scores.length;
      scores.push({ callsign: e.callsign, boards: reduced.scores.map((s) => ({ board: s.board, total: s.total, breakdown: s.breakdown })) });
    }
  }
  const newEntrants = plan.entrants.filter((e) => e.account === 'new').length;
  const estimate = Math.round(plan.toStore * ROWS_PER_CONTACT) + newEntrants * ROWS_PER_NEW_ENTRANT + results * ROWS_PER_RESULT;
  const budgetLeft = Math.max(0, UPLOAD_ROWS_PER_DAY - (await rowsWrittenToday(db, input.now)));
  const runs = estimate <= budgetLeft ? 1 : 1 + Math.ceil((estimate - budgetLeft) / UPLOAD_ROWS_PER_DAY);
  return {
    plan,
    periods,
    board,
    scores,
    writes: { estimate, budgetLeft, runs },
    ...(input.expect ? { comparison: compareWithPublished(scores, input.expect, { periods, board }) } : {}),
  };
}
