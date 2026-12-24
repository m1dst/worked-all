/**
 * 025: running a re-run. `dryRun` scores the planned contacts in memory with the rebuild's own
 * pipeline (map, keep the winners, reduce) and writes nothing (US1). `runImport` stores what the
 * plan accepted and rebuilds the contest, every step under the day's write budget (US2; research
 * R6, R7): a run stopped by the budget is carried on by the same command the next day.
 */
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { listsUsed } from '@worked-all/refdata';
import { enterForRerun } from '../entries/service.js';
import { bumpScoresStmt } from '../public/versions.js';
import { auditStmt } from '../refdata/audit.js';
import { rebuildContest, storedContest } from '../scoring/rebuild.js';
import { upsertContactsStmt } from '../scoring/store.js';
import { applyDiffStmts, diffWinners, mergeWinners, storedWinners, type Winners } from '../scoring/winners.js';
import { contextFrom, listsFor } from '../entries/context.js';
import { currentListVersion, type VersionsInForce } from '../refdata/contest-policy.js';
import type { RefStore } from '../refdata/d1-store.js';
import { CONTACT_COLUMNS, engineQsoOf, type ContactRow } from '../scoring/contacts.js';
import { compiledFrom, type ScoringContest } from '../scoring/contest-cache.js';
import { reduceAll, writeScoresStmts } from '../scoring/finish.js';
import { RECORDS_PER_BATCH, UPLOAD_ROWS_PER_DAY } from '../scoring/limits.js';
import { mapForContest } from '../scoring/map-batch.js';
import { nextMidnight, recordWritesStmt, rowsWrittenBy, rowsWrittenToday } from '../scoring/usage.js';
import { compareWithPublished, type Comparison, type EntrantScores, type PublishedRow } from './compare.js';
import { planRerun, type PlannedEntrant, type RerunInput, type RerunPlan } from './plan.js';

/**
 * Rows written, measured in workerd's D1 (025 T034; research.md): a contact is its row and one index
 * entry, plus each chunk's two counters; a credit is its row and two index entries; a score row the
 * same; an entrant's set-up (player, import, entry, rerun_entrants, version bump) about 16.
 */
export const ROWS_PER_CONTACT = 2.05;
const ROWS_PER_CREDIT = 1; // 0014: credits is WITHOUT ROWID with no other index
const ROWS_PER_SCORE = 3;
const SETUP_ROWS = 16;
/** An alias the import approves: its row, two index entries and the audit row. */
const ALIAS_ROWS = 4;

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
    await listsFor(db, contest, { playerId: e.playerId, callsign: e.callsign, aliases: e.aliases }, now),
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
  let credits = 0;
  let scoreRows = 0;
  if (plan.loaded) {
    const sc = await scoringContestFor(refStore, plan, input.now);
    for (const e of plan.entrants) {
      if (!e.eligible) continue;
      const { winners, reduced } = await scoreEntrant(db, sc, e, input.now);
      credits += winners.size;
      scoreRows += reduced.scores.length;
      scores.push({ callsign: e.callsign, boards: reduced.scores.map((s) => ({ board: s.board, total: s.total, breakdown: s.breakdown })) });
    }
  }
  const newEntrants = plan.entrants.filter((e) => e.account === 'new').length;
  const newAliases = plan.entrants.reduce((k, e) => k + e.newAliases.length, 0);
  const estimate =
    Math.round(plan.toStore * ROWS_PER_CONTACT) + newEntrants * SETUP_ROWS + newAliases * ALIAS_ROWS + credits * ROWS_PER_CREDIT + scoreRows * ROWS_PER_SCORE;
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

export interface ImportInput extends RerunInput {
  organiser: string;
  reason: string;
  /** The public note (FR-018); a later run without one keeps the first. */
  note?: string;
  /** Rows a day (default: the upload guard, UPLOAD_ROWS_PER_DAY). */
  budget?: number;
  /** Contacts per stored chunk (default RECORDS_PER_BATCH). */
  chunkSize?: number;
  /** Credits per rebuild statement. */
  creditChunk?: number;
}

export type ImportOutcome =
  | { ok: false; plan: RerunPlan }
  | {
      ok: true;
      plan: RerunPlan;
      /** Every contact stored and the contest rebuilt. */
      done: boolean;
      stoppedForBudget: boolean;
      /** When the budget resets (with a stop). */
      resumesAt?: number;
      rowsWritten: number;
      created: number;
      entered: number;
      stored: number;
      /** Entrants whose credits or scores the rebuild wrote. */
      rebuilt: number;
    };

class BudgetStop extends Error {}

export async function runImport(db: D1Database, refStore: RefStore, input: ImportInput): Promise<ImportOutcome> {
  const plan = await planRerun(db, refStore, input);
  if (plan.problems.length || !plan.contest.stored) return { ok: false, plan };
  const { now } = input;
  const contestId = plan.contest.id;
  const budget = input.budget ?? UPLOAD_ROWS_PER_DAY;
  const chunkSize = input.chunkSize ?? RECORDS_PER_BATCH;
  const creditChunk = input.creditChunk ?? 500;
  let used = await rowsWrittenToday(db, now);
  let rowsWritten = 0;
  const counts = { created: 0, entered: 0, stored: 0, rebuilt: 0 };

  const meter: Meter = {
    check(estimate) {
      if (estimate > budget) throw new Error(`One step of the re-run needs about ${estimate} rows, more than the day's budget of ${budget}.`);
      if (used + estimate > budget) throw new BudgetStop();
    },
    async record(results) {
      const rows = rowsWrittenBy(results);
      await recordWritesStmt(db, rows, now).run();
      used += rows + 1;
      rowsWritten += rows + 1;
    },
    async step(estimate, stmts) {
      if (!stmts.length) return;
      this.check(estimate);
      await this.record(await db.batch(stmts));
    },
  };
  const step: Step = (estimate, stmts) => meter.step(estimate, stmts);

  let stopped = false;
  try {
    for (const e of plan.entrants) await importEntrant(db, refStore, plan, e, input, meter, counts, chunkSize);
    await rebuildUnderBudget(db, refStore, contestId, now, step, counts, creditChunk);
    // A public note only when the organiser gives one with --note (owner, 2026-12-13: no default
    // note). It is on the public contest page, cached by the contest's scores version: bump it.
    await step(6, [
      bumpScoresStmt(db, contestId, now),
      input.note
        ? db
            .prepare(
              `INSERT INTO contest_reruns (contest_id, note, first_imported_at, last_imported_at) VALUES (?1, ?2, ?3, ?3)
               ON CONFLICT (contest_id) DO UPDATE SET last_imported_at = excluded.last_imported_at, note = excluded.note`,
            )
            .bind(contestId, input.note, now)
        : db.prepare('UPDATE contest_reruns SET last_imported_at = ?2 WHERE contest_id = ?1').bind(contestId, now),
      db
        .prepare(
          "UPDATE scoring_jobs SET status = 'done', state_json = NULL, cursor = NULL, finished_at = ?2, updated_at = ?2 WHERE contest_id = ?1 AND status IN ('pending', 'running')",
        )
        .bind(contestId, now),
      db.prepare('UPDATE rescore_requests SET done_at = ?2 WHERE contest_id = ?1 AND done_at IS NULL').bind(contestId, now),
    ]);
  } catch (err) {
    if (!(err instanceof BudgetStop)) throw err;
    stopped = true;
  }

  // One audit row per real run (contracts/cli.md), even when the budget stopped it.
  await refStore.batch([
    auditStmt(refStore, {
      at: now,
      actor: input.organiser.startsWith('organiser:') ? input.organiser : `organiser:${input.organiser}`,
      action: 'rerun.import',
      target: contestId,
      reason: input.reason,
      detail: {
        entrantsCreated: counts.created,
        entriesCreated: counts.entered,
        contactsStored: counts.stored,
        refused: plan.refused,
        files: input.source.files,
        stoppedForBudget: stopped,
      },
    }),
  ]);
  return {
    ok: true,
    plan,
    done: !stopped,
    stoppedForBudget: stopped,
    ...(stopped ? { resumesAt: nextMidnight(now) } : {}),
    rowsWritten,
    ...counts,
  };
}

type Step = (estimate: number, stmts: D1PreparedStatement[]) => Promise<void>;

/** Today's write budget: `check` stops the run before a step that wouldn't fit; `record` counts a step's rows. */
interface Meter {
  check(estimate: number): void;
  record(results: readonly { meta?: { rows_written?: number } }[]): Promise<void>;
  step: Step;
}

/** One entrant: their record, entry and import (once), then their contacts in chunks. */
async function importEntrant(
  db: D1Database,
  refStore: RefStore,
  plan: RerunPlan,
  e: PlannedEntrant,
  input: ImportInput,
  meter: Meter,
  counts: { created: number; entered: number; stored: number },
  chunkSize: number,
): Promise<void> {
  const { now } = input;
  const contestId = plan.contest.id;
  const actor = input.organiser.startsWith('organiser:') ? input.organiser : `organiser:${input.organiser}`;
  let playerId = e.playerId;
  let importId: string;
  const earlier =
    playerId === null
      ? null
      : await db
          .prepare('SELECT import_id, complete FROM rerun_entrants WHERE contest_id = ?1 AND player_id = ?2')
          .bind(contestId, playerId)
          .first<{ import_id: string; complete: number }>();
  if (earlier) importId = earlier.import_id;
  else {
    // The record (no credential: R5) is created on its own so the entry can name it.
    meter.check(SETUP_ROWS);
    if (playerId === null) {
      const res = await db
        .prepare("INSERT INTO players (callsign, status, created_at, updated_at) VALUES (?1, 'active', ?2, ?2) RETURNING id")
        .bind(e.callsign, now)
        .run<{ id: number }>();
      await meter.record([res]);
      playerId = res.results[0]!.id;
      counts.created++;
    }
    importId = crypto.randomUUID();
    const entry = await enterForRerun(db, {
      contestId,
      entrant: { playerId, callsign: e.callsign },
      organiser: input.organiser.replace(/^organiser:/, ''),
      group: e.group,
      declarations: e.declarations,
      firstUploadAt: e.firstContactAt ?? now,
      now,
      reason: input.reason,
    });
    if (!entry.ok) throw new Error(`${e.callsign}: ${entry.message}`);
    if (entry.stmts.length) counts.entered++;
    await meter.step(SETUP_ROWS, [
      ...(e.account === 'restore'
        ? [
            db.prepare("UPDATE players SET status = 'active', updated_at = ?2 WHERE id = ?1").bind(playerId, now),
            auditStmt(refStore, { at: now, actor, action: 'entrant.restore', target: e.callsign, reason: input.reason }),
          ]
        : []),
      db
        .prepare(
          `INSERT INTO imports (id, player_id, client_token, mode, source, status, batch_count, affected_games_json, created_at, updated_at, completed_at)
           VALUES (?1, ?2, ?3, 'merge', ?4, 'completed', 0, ?5, ?6, ?6, ?6)`,
        )
        .bind(importId, playerId, `rerun:${contestId}`, `Organiser re-run: ${contestId}`, JSON.stringify([contestId]), now),
      ...entry.stmts,
      db
        .prepare('INSERT INTO rerun_entrants (contest_id, player_id, created_player, import_id, imported_at) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(contestId, playerId, e.account === 'new' ? 1 : 0, importId, now),
    ]);
  }
  // The source's aliases, approved on the record before its contacts go in (once: a later run
  // finds them already approved).
  if (e.newAliases.length)
    await meter.step(
      e.newAliases.length * ALIAS_ROWS,
      e.newAliases.flatMap((a) => [
        db.prepare("DELETE FROM player_aliases WHERE callsign = ?1 AND status = 'revoked'").bind(a),
        db.prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, ?2, 'approved', ?3)").bind(playerId, a, now),
        auditStmt(refStore, { at: now, actor, action: 'alias.approve', target: a, reason: input.reason, detail: { player: playerId, rerun: contestId } }),
      ]),
    );
  if (earlier?.complete) return;

  const todo = e.accepted.filter((a) => !e.stored.has(a.eq.fingerprint));
  for (let i = 0; i < todo.length; i += chunkSize) {
    const chunk = todo.slice(i, i + chunkSize);
    await meter.step(Math.ceil(chunk.length * ROWS_PER_CONTACT) + 4, [
      upsertContactsStmt(
        db,
        { playerId: playerId!, importId, now },
        chunk.map((c) => c.row),
        0,
        { createdAt: 'qso' },
      ),
      db
        .prepare(
          'UPDATE imports SET batch_count = batch_count + 1, records_received = records_received + ?2, records_accepted = records_accepted + ?2, updated_at = ?3 WHERE id = ?1',
        )
        .bind(importId, chunk.length, now),
      db.prepare('UPDATE rerun_entrants SET contacts = contacts + ?3 WHERE contest_id = ?1 AND player_id = ?2').bind(contestId, playerId, chunk.length),
    ]);
    counts.stored += chunk.length;
  }
  await meter.step(2, [db.prepare('UPDATE rerun_entrants SET complete = 1 WHERE contest_id = ?1 AND player_id = ?2').bind(contestId, playerId)]);
}

/**
 * R7, budgeted: the contest rebuilt from what is stored, each entrant's credits written in slices
 * and then their scores. What is already stored is diffed away, so a resumed (or repeated) run
 * writes only what is missing.
 */
async function rebuildUnderBudget(
  db: D1Database,
  refStore: RefStore,
  contestId: string,
  now: number,
  step: Step,
  counts: { rebuilt: number },
  creditChunk: number,
): Promise<void> {
  const rebuilt = await rebuildContest(db, refStore, contestId, now);
  const stored = new Map((await storedContest(db, contestId)).entrants.map((e) => [e.playerId, e]));
  for (const r of rebuilt.entrants) {
    const before = await storedWinners(db, contestId, r.playerId);
    const diff = diffWinners(before, rebuilt.winners.get(r.playerId) ?? new Map());
    const writes = [...diff.inserts, ...diff.updates];
    let touched = false;
    if (diff.deletes.length) {
      await step(diff.deletes.length + 2, applyDiffStmts(db, contestId, r.playerId, { inserts: [], updates: [], deletes: diff.deletes }));
      touched = true;
    }
    for (let i = 0; i < writes.length; i += creditChunk) {
      const slice = writes.slice(i, i + creditChunk);
      await step(slice.length * ROWS_PER_CREDIT + 2, applyDiffStmts(db, contestId, r.playerId, { inserts: slice, updates: [], deletes: [] }));
      touched = true;
    }
    if (canonicalJson(stored.get(r.playerId)?.scores ?? []) !== canonicalJson(r.scores)) {
      const reduced = rebuilt.reduced.get(r.playerId) ?? { score: {}, scores: [] };
      // 028: + 1 for the home-country statement.
      await step((reduced.scores.length + 1) * ROWS_PER_SCORE + 3, writeScoresStmts(db, rebuilt.sc, r.playerId, reduced, now, r.callsign));
      touched = true;
    }
    if (touched) counts.rebuilt++;
  }
}
