/**
 * Judges' adjustments (007 US2; research R4, R5; constitution V): explicit, audited, reasoned
 * records layered on computed results.
 *
 * - `disallow` excludes one contact from the contest (005's exclusions, marked with the
 *   adjustment) and re-scores the entrant, so the next earliest contact takes each freed credit.
 * - `points` and `disqualify` change nothing stored; every ranking applies them (`apply.ts`).
 *
 * Made during judging, or after final as a pending correction (published by `correct.ts`).
 */
import type { Contest } from '@worked-all/rules-engine';
import type { RefStore } from '../refdata/d1-store.js';
import { activeJob, createJobsStmts, stepJob } from '../scoring/jobs.js';
import { bumpScoresStmt } from '../public/versions.js';

export const MAX_ADJUSTMENTS = 100;

export class AdjustError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export type AdjustKind = 'disallow' | 'points' | 'disqualify';

export interface AdjustInput {
  contestId: string;
  callsign: string;
  kind: AdjustKind;
  /** Points: required. Disqualify: one board, or null/absent for the whole contest. */
  board?: string | null;
  fingerprint?: string;
  amount?: number;
  publicReason: string;
  privateNote?: string | null;
  /** The organiser's name; audited as `organiser:<name>`. */
  actor: string;
  reason: string;
  now: number;
}

export interface Adjustment {
  id: number;
  contestId: string;
  playerId: number;
  callsign: string;
  kind: AdjustKind;
  board: string | null;
  fingerprint: string | null;
  amount: number | null;
  publicReason: string;
  privateNote: string | null;
  phase: 'judging' | 'correction';
  publishedIn: number | null;
  madeBy: string;
  madeAt: number;
  undoneBy: string | null;
  undoneAt: number | null;
  undoReason: string | null;
}

interface ContestRow {
  id: string;
  title: string;
  status: string;
  rules_json: string;
  starts_at: number;
  ends_at: number;
}

const fail = (code: string, message: string) => new AdjustError(code, message);

async function contestFor(db: D1Database, id: string): Promise<{ row: ContestRow; contest: Contest; phase: 'judging' | 'correction' }> {
  const row = await db.prepare('SELECT id, title, status, rules_json, starts_at, ends_at FROM contests WHERE id = ?1').bind(id).first<ContestRow>();
  if (!row) throw fail('NOT_FOUND', `No contest ${id}.`);
  if (row.status !== 'judging' && row.status !== 'final')
    throw fail('NOT_JUDGING', `${row.title} is ${row.status}. Adjustments are made during judging (or as a correction once the results are final).`);
  return { row, contest: JSON.parse(row.rules_json) as Contest, phase: row.status === 'final' ? 'correction' : 'judging' };
}

/** Records an adjustment. A disallowance queues the entrant's re-scoring (run it with `runEntrantJobs`). */
export async function makeAdjustment(db: D1Database, input: AdjustInput): Promise<Adjustment> {
  const { row, contest, phase } = await contestFor(db, input.contestId);
  const publicReason = input.publicReason.trim();
  if (publicReason.length < 1 || publicReason.length > 200) throw fail('VALIDATION_FAILED', 'The public reason must be 1–200 characters.');
  const privateNote = input.privateNote?.trim() || null;
  if (privateNote && privateNote.length > 500) throw fail('VALIDATION_FAILED', 'The private note can be at most 500 characters.');
  const count = (await db.prepare('SELECT COUNT(*) AS n FROM adjustments WHERE contest_id = ?1').bind(row.id).first<{ n: number }>())!.n;
  if (count >= MAX_ADJUSTMENTS) throw fail('TOO_MANY', `${row.title} already has ${MAX_ADJUSTMENTS} adjustments, the most a contest can hold.`);

  const call = input.callsign.trim().toUpperCase();
  const player = await db
    .prepare(
      `SELECT p.id FROM players p JOIN entries e ON e.player_id = p.id AND e.contest_id = ?2
        WHERE p.callsign = ?1 AND e.status = 'active' AND p.status <> 'deleted'`,
    )
    .bind(call, row.id)
    .first<{ id: number }>();
  if (!player) throw fail('NOT_FOUND', `${call} has no active entry in ${row.title}.`);

  const visible = new Set(contest.leaderboards.filter((b) => !b.hidden).map((b) => b.id));
  let board: string | null = null;
  let fingerprint: string | null = null;
  let amount: number | null = null;
  if (input.kind === 'points' || (input.kind === 'disqualify' && input.board)) {
    board = input.board ?? null;
    if (!board || !visible.has(board))
      throw fail('VALIDATION_FAILED', `${row.title} has no leaderboard "${input.board ?? ''}". Boards: ${[...visible].join(', ')}.`);
  }
  if (input.kind === 'points') {
    amount = input.amount ?? NaN;
    if (!Number.isInteger(amount) || amount === 0 || amount < -100000 || amount > 100000)
      throw fail('VALIDATION_FAILED', 'Points must be a whole number from −100000 to 100000, not 0.');
  }
  if (input.kind === 'disallow') {
    fingerprint = (input.fingerprint ?? '').trim();
    const contact = await db
      .prepare('SELECT qso_at FROM contacts WHERE player_id = ?1 AND fingerprint = ?2')
      .bind(player.id, fingerprint)
      .first<{ qso_at: number }>();
    if (!contact) throw fail('NOT_FOUND', `${call} has no contact ${fingerprint}.`);
    if (contact.qso_at < row.starts_at || contact.qso_at >= row.ends_at) throw fail('VALIDATION_FAILED', `That contact is outside ${row.title}'s dates.`);
    const excluded = await db
      .prepare('SELECT adjustment_id FROM contact_exclusions WHERE player_id = ?1 AND contest_id = ?2 AND fingerprint = ?3')
      .bind(player.id, row.id, fingerprint)
      .first<{ adjustment_id: number | null }>();
    if (excluded)
      throw fail(
        'ALREADY_EXCLUDED',
        excluded.adjustment_id !== null ? 'That contact is already disallowed.' : `That contact no longer counts: ${call} replaced it with a later upload.`,
      );
  }

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO adjustments (contest_id, player_id, kind, board, fingerprint, amount, public_reason, private_note, phase, made_by, made_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11) RETURNING id`,
      )
      .bind(row.id, player.id, input.kind, board, fingerprint, amount, publicReason, privateNote, phase, `organiser:${input.actor}`, input.now),
  ];
  if (fingerprint !== null)
    stmts.push(
      // Right after the adjustment's insert, so last_insert_rowid() is its id.
      db
        .prepare(
          'INSERT INTO contact_exclusions (player_id, contest_id, fingerprint, created_at, import_id, adjustment_id) VALUES (?1, ?2, ?3, ?4, NULL, last_insert_rowid())',
        )
        .bind(player.id, row.id, fingerprint, input.now),
    );
  if (fingerprint !== null && phase === 'judging')
    stmts.push(...createJobsStmts(db, { contestId: row.id, playerIds: [player.id], cause: 'organiser', requestId: null, now: input.now }));
  stmts.push(
    db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(
        input.now,
        `organiser:${input.actor}`,
        'results.adjust',
        `${row.id}:${call}`,
        input.reason,
        JSON.stringify({ kind: input.kind, board, amount, fingerprint, phase }),
      ),
  );
  if (phase === 'judging') stmts.push(bumpScoresStmt(db, row.id, input.now));
  const res = await db.batch(stmts);
  const id = (res[0]!.results[0] as { id: number }).id;
  return (await getAdjustment(db, row.id, id))!;
}

/** Undoes an adjustment that hasn't been published in a results revision. */
export async function undoAdjustment(
  db: D1Database,
  input: { contestId: string; id: number; actor: string; reason: string; now: number },
): Promise<Adjustment> {
  const { row, phase } = await contestFor(db, input.contestId);
  const a = await getAdjustment(db, row.id, input.id);
  if (!a) throw fail('NOT_FOUND', `${row.title} has no adjustment ${input.id}.`);
  if (a.undoneAt !== null) throw fail('ALREADY_UNDONE', `Adjustment ${a.id} was already undone.`);
  if (a.publishedIn !== null) throw fail('PUBLISHED', `Adjustment ${a.id} is part of published results revision ${a.publishedIn}; make a correction instead.`);
  const undoReason = input.reason.trim().slice(0, 200);
  const stmts: D1PreparedStatement[] = [
    db
      .prepare('UPDATE adjustments SET undone_by = ?3, undone_at = ?4, undo_reason = ?5 WHERE contest_id = ?1 AND id = ?2')
      .bind(row.id, a.id, `organiser:${input.actor}`, input.now, undoReason),
  ];
  if (a.kind === 'disallow') {
    stmts.push(db.prepare('DELETE FROM contact_exclusions WHERE adjustment_id = ?1').bind(a.id));
    if (phase === 'judging')
      stmts.push(...createJobsStmts(db, { contestId: row.id, playerIds: [a.playerId], cause: 'organiser', requestId: null, now: input.now }));
  }
  stmts.push(
    db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(input.now, `organiser:${input.actor}`, 'results.undo', `${row.id}:${a.callsign}`, input.reason, JSON.stringify({ id: a.id, kind: a.kind })),
  );
  if (phase === 'judging') stmts.push(bumpScoresStmt(db, row.id, input.now));
  await db.batch(stmts);
  return (await getAdjustment(db, row.id, a.id))!;
}

const SELECT = `SELECT a.id, a.contest_id, a.player_id, p.callsign, a.kind, a.board, a.fingerprint, a.amount, a.public_reason, a.private_note, a.phase,
                       a.published_in, a.made_by, a.made_at, a.undone_by, a.undone_at, a.undo_reason
                  FROM adjustments a JOIN players p ON p.id = a.player_id`;

interface Row {
  id: number;
  contest_id: string;
  player_id: number;
  callsign: string;
  kind: AdjustKind;
  board: string | null;
  fingerprint: string | null;
  amount: number | null;
  public_reason: string;
  private_note: string | null;
  phase: 'judging' | 'correction';
  published_in: number | null;
  made_by: string;
  made_at: number;
  undone_by: string | null;
  undone_at: number | null;
  undo_reason: string | null;
}

const fromRow = (r: Row): Adjustment => ({
  id: r.id,
  contestId: r.contest_id,
  playerId: r.player_id,
  callsign: r.callsign,
  kind: r.kind,
  board: r.board,
  fingerprint: r.fingerprint,
  amount: r.amount,
  publicReason: r.public_reason,
  privateNote: r.private_note,
  phase: r.phase,
  publishedIn: r.published_in,
  madeBy: r.made_by,
  madeAt: r.made_at,
  undoneBy: r.undone_by,
  undoneAt: r.undone_at,
  undoReason: r.undo_reason,
});

export async function getAdjustment(db: D1Database, contestId: string, id: number): Promise<Adjustment | null> {
  const r = await db.prepare(`${SELECT} WHERE a.contest_id = ?1 AND a.id = ?2`).bind(contestId, id).first<Row>();
  return r ? fromRow(r) : null;
}

export async function listAdjustments(db: D1Database, contestId: string): Promise<Adjustment[]> {
  return (await db.prepare(`${SELECT} WHERE a.contest_id = ?1 ORDER BY a.id`).bind(contestId).all<Row>()).results.map(fromRow);
}

/**
 * Runs the entrant's queued re-scoring job to completion here (research R4: promptly, not on the
 * 5-minute tick). 039: while the runner or a page holds the job's lease, this waits a second and
 * looks again, for at most a lease and a half, rather than stepping beside it.
 */
export async function runEntrantJobs(
  db: D1Database,
  refStore: RefStore,
  contestId: string,
  playerId: number,
  now: number,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((ok) => setTimeout(ok, ms)),
): Promise<number> {
  let steps = 0;
  let waits = 0;
  for (let job = await activeJob(db, contestId, playerId); job && steps < 1000; job = await activeJob(db, contestId, playerId)) {
    const r = await stepJob(db, refStore, job, now);
    if (r.skipped) {
      if (++waits > 90) throw fail('RESCORE_FAILED', `Re-scoring ${contestId} for player ${playerId} is held by another stepper; try again shortly.`);
      await wait(1000);
      continue;
    }
    steps++;
    if (r.status === 'failed') throw fail('RESCORE_FAILED', `Re-scoring ${contestId} for player ${playerId} failed; see npm run scoring -- jobs.`);
  }
  return steps;
}

/** The public text of an adjustment's effect (contracts/http-api.md). */
export function effectText(a: Pick<Adjustment, 'kind' | 'amount' | 'board'>, boardTitle: (id: string) => string): string {
  if (a.kind === 'disallow') return 'Contact disallowed';
  if (a.kind === 'points') return `${a.amount! > 0 ? '+' : '−'}${Math.abs(a.amount!)} point${Math.abs(a.amount!) === 1 ? '' : 's'}`;
  return a.board ? `Disqualified from ${boardTitle(a.board)}` : 'Disqualified';
}
