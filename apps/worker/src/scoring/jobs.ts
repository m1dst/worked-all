/**
 * Scoring jobs (005 T032; research R6, ADR-0014): rebuild one entrant's results in one contest in
 * bounded steps. Each step maps the next contacts (by fingerprint, after `cursor`) and merges their
 * candidates into the winners kept in `state_json` (one row written per step). The final step
 * also maps contacts sent while the job ran, applies only the differences to `credits`, writes
 * `scores`, and records the main board's total before and after (for 003's changelog counts).
 */
import { getContest } from '../contests/store.js';
import { entrantContextFor } from '../entries/service.js';
import { getEntry } from '../entries/store.js';
import type { RefStore } from '../refdata/d1-store.js';
import { scrub } from '../refdata/jobs.js';
import { compiledFrom } from './contest-cache.js';
import { CONTACT_COLUMNS, engineQsoOf, type ContactRow } from './contacts.js';
import { reduceAll, writeScoresStmts } from './finish.js';
import { COLD_CONTACTS_PER_STEP, CONTACTS_PER_STEP } from './limits.js';
import { mapForContest } from './map-batch.js';
import { mainBoard, mainBoardFor, scores } from './store.js';
import { applyDiffStmts, decodeWinners, diffWinners, encodeWinners, mergeWinners, storedWinners } from './winners.js';

export type JobCause = 'replace' | 'country' | 'list' | 'alias' | 'group' | 'declaration' | 'restore' | 'custom' | 'organiser';
export const MAX_ATTEMPTS = 3;
/** CPU guard between contacts (effective in Node; in workerd the clock only moves on I/O, so the count bounds the step). */
export const STEP_CPU_MS = 6;

export interface JobRow {
  id: number;
  contest_id: string;
  player_id: number;
  cause: JobCause;
  request_id: number | null;
  status: 'pending' | 'running' | 'done' | 'failed';
  cursor: string | null;
  state_json: string | null;
  contacts_done: number;
  attempts: number;
  old_total: number | null;
  new_total: number | null;
  created_at: number;
  updated_at: number;
}

const JOB_COLUMNS =
  'id, contest_id, player_id, cause, request_id, status, cursor, state_json, contacts_done, attempts, old_total, new_total, created_at, updated_at';

/**
 * Statements creating jobs for (contest, each player). A pair that already has an active job has
 * it restarted from the beginning under the new cause and request (its earlier steps may have used
 * reference data that has since changed): one active job per pair.
 */
export function createJobsStmts(
  db: D1Database,
  input: { contestId: string; playerIds: number[]; cause: JobCause; requestId: number | null; now: number },
): D1PreparedStatement[] {
  if (!input.playerIds.length) return [];
  const ids = JSON.stringify(input.playerIds);
  return [
    db
      .prepare(
        `UPDATE scoring_jobs SET status = 'pending', cursor = NULL, state_json = NULL, contacts_done = 0, attempts = 0, old_total = NULL, new_total = NULL,
                cause = ?2, request_id = COALESCE(?3, request_id), updated_at = ?4, error = NULL
          WHERE contest_id = ?1 AND status IN ('pending', 'running') AND player_id IN (SELECT value FROM json_each(?5))`,
      )
      .bind(input.contestId, input.cause, input.requestId, input.now, ids),
    db
      .prepare(
        `INSERT OR IGNORE INTO scoring_jobs (contest_id, player_id, cause, request_id, status, created_at, updated_at)
         SELECT ?1, value, ?2, ?3, 'pending', ?4, ?4 FROM json_each(?5)`,
      )
      .bind(input.contestId, input.cause, input.requestId, input.now, ids),
  ];
}

export async function createJob(
  db: D1Database,
  input: { contestId: string; playerId: number; cause: JobCause; requestId?: number | null; now: number },
): Promise<JobRow> {
  await db.batch(
    createJobsStmts(db, { contestId: input.contestId, playerIds: [input.playerId], cause: input.cause, requestId: input.requestId ?? null, now: input.now }),
  );
  return (await activeJob(db, input.contestId, input.playerId))!;
}

export async function activeJob(db: D1Database, contestId: string, playerId: number): Promise<JobRow | null> {
  return db
    .prepare(`SELECT ${JOB_COLUMNS} FROM scoring_jobs WHERE contest_id = ?1 AND player_id = ?2 AND status IN ('pending', 'running')`)
    .bind(contestId, playerId)
    .first<JobRow>();
}

export async function getJob(db: D1Database, id: number): Promise<JobRow | null> {
  return db.prepare(`SELECT ${JOB_COLUMNS} FROM scoring_jobs WHERE id = ?1`).bind(id).first<JobRow>();
}

export async function nextActiveJob(db: D1Database): Promise<JobRow | null> {
  return db.prepare(`SELECT ${JOB_COLUMNS} FROM scoring_jobs WHERE status IN ('pending', 'running') ORDER BY id LIMIT 1`).first<JobRow>();
}

export interface StepResult {
  job: number;
  status: JobRow['status'];
  contactsMapped: number;
  contactsDone: number;
  rowsWritten: number;
  /** Main board totals, set on the final step. */
  oldTotal?: number;
  newTotal?: number;
  score?: Record<string, number>;
}

/** Contacts of the entrant in the contest's period, not excluded from it. */
const IN_CONTEST = `FROM contacts c WHERE c.player_id = ?1 AND c.qso_at >= ?2 AND c.qso_at < ?3
   AND NOT EXISTS (SELECT 1 FROM contact_exclusions x WHERE x.player_id = c.player_id AND x.contest_id = ?4 AND x.fingerprint = c.fingerprint)`;

export async function contactsInContest(db: D1Database, playerId: number, contestId: string, period: { start: number; end: number }): Promise<number> {
  const r = await db.prepare(`SELECT COUNT(*) AS n ${IN_CONTEST}`).bind(playerId, period.start, period.end, contestId).first<{ n: number }>();
  return r?.n ?? 0;
}

/** Runs one step of a job. Errors are counted; the third marks the job failed. */
/** `maxContacts` and `cpuMs` default to the cron's sizes; ADR-0041's runner passes larger ones. */
export interface StepOptions {
  maxContacts?: number;
  cpuMs?: number;
}

export async function stepJob(db: D1Database, refStore: RefStore, job: JobRow, now: number, opts: StepOptions = {}): Promise<StepResult> {
  try {
    return await step(db, refStore, job, now, opts.maxContacts, opts.cpuMs ?? STEP_CPU_MS);
  } catch (e) {
    const attempts = job.attempts + 1;
    const status = attempts >= MAX_ATTEMPTS ? 'failed' : job.status;
    await db
      .prepare('UPDATE scoring_jobs SET attempts = ?2, status = ?3, error = ?4, updated_at = ?5 WHERE id = ?1')
      .bind(job.id, attempts, status, scrub(e instanceof Error ? e.message : String(e)), now)
      .run();
    if (status === 'failed') return { job: job.id, status, contactsMapped: 0, contactsDone: job.contacts_done, rowsWritten: 1 };
    throw e;
  }
}

async function step(db: D1Database, refStore: RefStore, job: JobRow, now: number, maxContacts: number | undefined, cpuMs: number): Promise<StepResult> {
  if (job.status === 'done' || job.status === 'failed')
    return { job: job.id, status: job.status, contactsMapped: 0, contactsDone: job.contacts_done, rowsWritten: 0 };
  const loaded = await getContest(db, job.contest_id);
  if (!loaded) throw new Error('contest missing');
  // 007 (research R8): a final contest's results are its published record; nothing re-scores it
  // here. Corrections re-score locally in the organiser's command.
  if (loaded.row.status === 'final') {
    await db.prepare("UPDATE scoring_jobs SET status = 'done', updated_at = ?2 WHERE id = ?1").bind(job.id, now).run();
    return { job: job.id, status: 'done', contactsMapped: 0, contactsDone: job.contacts_done, rowsWritten: 1 };
  }
  const entry = await getEntry(db, job.contest_id, job.player_id);
  const sc = await compiledFrom(refStore, loaded.row, loaded.contest, now);
  const period = { start: sc.cc.period.start, end: sc.cc.period.end };
  const max = maxContacts ?? (sc.fresh ? COLD_CONTACTS_PER_STEP : CONTACTS_PER_STEP);
  const player = await db.prepare('SELECT status FROM players WHERE id = ?1').bind(job.player_id).first<{ status: string }>();
  const entrant = scores(entry?.status) && player?.status !== 'deleted' ? await entrantContextFor(db, job.contest_id, job.player_id, now) : null;
  const board = entrant ? mainBoardFor(sc.cc, entrant) : mainBoard(loaded.contest);
  let oldTotal = job.old_total;
  if (oldTotal === null) {
    const s = await db
      .prepare('SELECT total FROM scores WHERE contest_id = ?1 AND board = ?2 AND player_id = ?3')
      .bind(job.contest_id, board, job.player_id)
      .first<{ total: number }>();
    oldTotal = s?.total ?? 0;
  }

  const winners = decodeWinners(job.state_json);
  let mapped = 0;
  let cursor = job.cursor;
  let finished = true;
  if (entrant) {
    const rows = (
      await db
        .prepare(`SELECT ${CONTACT_COLUMNS} ${IN_CONTEST} AND c.fingerprint > ?5 ORDER BY c.fingerprint LIMIT ?6`)
        .bind(job.player_id, period.start, period.end, job.contest_id, cursor ?? '', max)
        .all<ContactRow>()
    ).results;
    const started = performance.now();
    for (const r of rows) {
      mergeWinners(winners, mapForContest(sc.cc, [engineQsoOf(r, job.contest_id)], entrant));
      mapped++;
      cursor = r.fingerprint;
      if (performance.now() - started > cpuMs) break;
    }
    finished = rows.length < max && mapped === rows.length;
  }

  if (!finished) {
    await db
      .prepare(
        "UPDATE scoring_jobs SET status = 'running', cursor = ?2, state_json = ?3, contacts_done = contacts_done + ?4, old_total = ?5, attempts = 0, updated_at = ?6 WHERE id = ?1",
      )
      .bind(job.id, cursor, encodeWinners(winners), mapped, oldTotal, now)
      .run();
    return { job: job.id, status: 'running', contactsMapped: mapped, contactsDone: job.contacts_done + mapped, rowsWritten: 1 };
  }

  // Final step: contacts sent while the job ran may sit behind the cursor; map them too (merging is idempotent).
  if (entrant) {
    const late = (
      await db
        .prepare(`SELECT ${CONTACT_COLUMNS} ${IN_CONTEST} AND c.updated_at >= ?5 AND c.fingerprint <= ?6`)
        .bind(job.player_id, period.start, period.end, job.contest_id, job.created_at, cursor ?? '')
        .all<ContactRow>()
    ).results;
    mergeWinners(
      winners,
      mapForContest(
        sc.cc,
        late.map((r) => engineQsoOf(r, job.contest_id)),
        entrant,
      ),
    );
  }
  const stored = await storedWinners(db, job.contest_id, job.player_id);
  const diff = diffWinners(stored, winners);
  const reduced = entrant ? reduceAll(sc, winners, entrant) : { score: {}, scores: [] };
  const newTotal = reduced.score[board] ?? 0;
  const results = await db.batch([
    ...applyDiffStmts(db, job.contest_id, job.player_id, diff),
    ...writeScoresStmts(db, sc, job.player_id, reduced, now, entrant?.callsign ?? null),
    db
      .prepare(
        "UPDATE scoring_jobs SET status = 'done', cursor = NULL, state_json = NULL, contacts_done = contacts_done + ?2, old_total = ?3, new_total = ?4, attempts = 0, error = NULL, updated_at = ?5, finished_at = ?5 WHERE id = ?1",
      )
      .bind(job.id, mapped, oldTotal, newTotal, now),
  ]);
  return {
    job: job.id,
    status: 'done',
    contactsMapped: mapped,
    contactsDone: job.contacts_done + mapped,
    rowsWritten: results.reduce((n, r) => n + (r.meta.rows_written ?? 0), 0),
    oldTotal,
    newTotal,
    score: reduced.score,
  };
}
