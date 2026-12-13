/**
 * Finalising and results revisions (007 US3; FR-015–FR-019; research R7, R9).
 *
 * A revision is built from the adjusted standings and the award preview, written in chunks that
 * nobody reads yet, then published by one batch that inserts its `result_revisions` row (readers
 * use only revisions that have one), moves the contest to final the first time, and records the
 * changelog, the audit row and the version bumps. A run interrupted before publishing is cleaned up
 * by the next. Called only from the organiser's command (constitution I).
 */
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { ENGINE_VERSION, type Contest } from '@worked-all/rules-engine';
import { versionsInForce } from '../refdata/contest-policy.js';
import { createD1RefStore } from '../refdata/d1-store.js';
import { bumpScoresStmt, bumpSiteStmt } from '../public/versions.js';
import { AdjustError } from './adjust.js';
import type { AdjustmentRow } from './apply.js';
import { awardsPreview, type AwardsPreview } from './awards-preview.js';
import { newRef } from './certificates.js';
import { funRowsFor, type FunRow } from './fun.js';

export interface ResultRow {
  board: string;
  playerId: number;
  rank: number;
  callsign: string;
  grp: string | null;
  total: number;
  adjustment: number;
  breakdown: string;
  bonuses: string;
}

export interface AwardRow {
  awardId: string;
  place: number;
  seq: number;
  title: string;
  board: string;
  segment: string | null;
  playerId: number | null;
  callsign: string | null;
  score: number | null;
}

export interface CertPlan {
  ref: string;
  playerId: number;
  callsign: string;
  kind: 'award' | 'participation' | 'fun';
  awardId: string | null;
  place: number | null;
  /** Carried over from an earlier revision (content unchanged). */
  carried: boolean;
}

export interface RevisionPlan {
  contestId: string;
  revision: number;
  rows: ResultRow[];
  awards: AwardRow[];
  certificates: CertPlan[];
  /** Earlier certificates whose content this revision changes or drops. */
  superseded: string[];
  preview: AwardsPreview;
  /** 026: the fun awards' winners, when the contest's fun awards are on. */
  fun: FunRow[];
}

interface ContestRow {
  id: string;
  title: string;
  status: string;
  rules_json: string;
  rules_hash: string;
}

async function contestRow(db: D1Database, id: string): Promise<ContestRow> {
  const row = await db.prepare('SELECT id, title, status, rules_json, rules_hash FROM contests WHERE id = ?1').bind(id).first<ContestRow>();
  if (!row) throw new AdjustError('NOT_FOUND', `No contest ${id}.`);
  return row;
}

export async function currentRevision(db: D1Database, contestId: string): Promise<number | null> {
  return (await db.prepare('SELECT MAX(revision) AS r FROM result_revisions WHERE contest_id = ?1').bind(contestId).first<{ r: number | null }>())?.r ?? null;
}

/** Certificates in force in a revision: issued in it or earlier, and not superseded by then. */
export const CERTS_IN = `contest_id = ?1 AND revision <= ?2 AND (superseded_in IS NULL OR superseded_in > ?2)`;

const certKey = (c: { playerId: number; kind: string; awardId: string | null; place: number | null }) =>
  `${c.playerId}|${c.kind}|${c.awardId ?? ''}|${c.place ?? ''}`;

/** Everything revision `n` will hold, computed from the stored scores and the adjustments. */
export async function buildRevision(
  db: D1Database,
  contestId: string,
  n: number,
  opts: { adjustments?: readonly AdjustmentRow[]; newRef?: () => string; now?: number } = {},
): Promise<RevisionPlan> {
  const row = await contestRow(db, contestId);
  const contest = JSON.parse(row.rules_json) as Contest;
  const preview = (await awardsPreview(db, contestId, opts.adjustments ? { adjustments: opts.adjustments } : {}))!;
  const visible = contest.leaderboards.filter((b) => !b.hidden);
  const rows: ResultRow[] = visible.flatMap((b) =>
    (preview.standings.get(b.id) ?? []).map((r) => ({
      board: b.id,
      playerId: r.playerId,
      rank: r.rank,
      callsign: r.callsign,
      grp: contest.entry.groups ? r.group : null,
      total: r.score.total,
      adjustment: r.adjustment,
      breakdown: canonicalJson(r.score.breakdown),
      bonuses: canonicalJson(r.score.bonuses),
    })),
  );
  const awards: AwardRow[] = [];
  for (const a of preview.awards) {
    for (const p of a.places)
      p.winners.forEach((w, seq) =>
        awards.push({
          awardId: a.awardId,
          place: p.place,
          seq,
          title: a.title,
          board: a.board,
          segment: a.segment,
          playerId: w.playerId,
          callsign: w.callsign,
          score: w.score,
        }),
      );
    for (const x of a.notAwarded)
      awards.push({
        awardId: a.awardId,
        place: x.place,
        seq: 0,
        title: a.title,
        board: a.board,
        segment: a.segment,
        playerId: null,
        callsign: null,
        score: null,
      });
  }

  // 026: fun awards, from the finalists' counting contacts (research R2), when they are on.
  const fun = await funRowsFor(db, createD1RefStore(db), contestId, opts.now ?? Math.floor(Date.now() / 1000), {
    ...(opts.adjustments ? { adjustments: opts.adjustments } : {}),
    players: new Set(rows.map((r) => r.playerId)),
  });

  // Certificates: one per award place won, and one participation certificate per finalist.
  const wanted: Omit<CertPlan, 'ref' | 'carried'>[] = awards
    .filter((a) => a.playerId !== null)
    .map((a) => ({ playerId: a.playerId!, callsign: a.callsign!, kind: 'award' as const, awardId: a.awardId, place: a.place }));
  const finalists = new Map(rows.map((r) => [r.playerId, r.callsign]));
  for (const [playerId, callsign] of finalists) wanted.push({ playerId, callsign, kind: 'participation', awardId: null, place: null });
  // 026: one fun certificate per winner of each fun award (joint winners each get one).
  for (const f of fun) wanted.push({ playerId: f.playerId, callsign: f.callsign, kind: 'fun', awardId: f.kind, place: 1 });

  // A correction keeps the reference of every certificate whose content is unchanged (R10).
  const earlier =
    n > 1
      ? (
          await db
            .prepare(`SELECT ref, player_id, kind, award_id, place FROM certificates WHERE ${CERTS_IN}`)
            .bind(contestId, n - 1)
            .all<{ ref: string; player_id: number; kind: string; award_id: string | null; place: number | null }>()
        ).results
      : [];
  const byKey = new Map(earlier.map((c) => [certKey({ playerId: c.player_id, kind: c.kind, awardId: c.award_id, place: c.place }), c.ref]));
  const make = opts.newRef ?? (() => newRef());
  const certificates: CertPlan[] = wanted.map((w) => {
    const ref = byKey.get(certKey(w));
    return ref ? { ...w, ref, carried: true } : { ...w, ref: make(), carried: false };
  });
  const kept = new Set(certificates.filter((c) => c.carried).map((c) => c.ref));
  const superseded = earlier.map((c) => c.ref).filter((r) => !kept.has(r));
  return { contestId, revision: n, rows, awards, certificates, superseded, preview, fun };
}

const CHUNK = 250;

/** Writes revision `n`'s rows, awards and new certificates (nobody reads them until it's published). */
export async function writeRevision(db: D1Database, plan: RevisionPlan): Promise<void> {
  const { contestId: c, revision: n } = plan;
  // Leftovers of an earlier, interrupted attempt at the same revision.
  await db.batch([
    db.prepare('DELETE FROM result_rows WHERE contest_id = ?1 AND revision = ?2').bind(c, n),
    db.prepare('DELETE FROM award_results WHERE contest_id = ?1 AND revision = ?2').bind(c, n),
    db.prepare('DELETE FROM certificates WHERE contest_id = ?1 AND revision = ?2').bind(c, n),
    db.prepare('DELETE FROM fun_award_results WHERE contest_id = ?1 AND revision = ?2').bind(c, n),
  ]);
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < plan.rows.length; i += CHUNK)
    stmts.push(
      db
        .prepare(
          // 034: each row's period detail is copied from its score as it stands now, in this statement.
          `INSERT INTO result_rows (contest_id, revision, board, player_id, rank, callsign, grp, total, adjustment, breakdown_json, bonuses_json, detail_json)
           SELECT ?1, ?2, json_extract(value, '$.board'), json_extract(value, '$.playerId'), json_extract(value, '$.rank'), json_extract(value, '$.callsign'),
                  json_extract(value, '$.grp'), json_extract(value, '$.total'), json_extract(value, '$.adjustment'), json_extract(value, '$.breakdown'), json_extract(value, '$.bonuses'),
                  (SELECT s.detail_json FROM scores s
                    WHERE s.contest_id = ?1 AND s.board = json_extract(value, '$.board') AND s.player_id = json_extract(value, '$.playerId'))
             FROM json_each(?3)`,
        )
        .bind(c, n, JSON.stringify(plan.rows.slice(i, i + CHUNK))),
    );
  for (let i = 0; i < plan.awards.length; i += CHUNK)
    stmts.push(
      db
        .prepare(
          `INSERT INTO award_results (contest_id, revision, award_id, place, seq, title, board, segment, player_id, callsign, score)
           SELECT ?1, ?2, json_extract(value, '$.awardId'), json_extract(value, '$.place'), json_extract(value, '$.seq'), json_extract(value, '$.title'),
                  json_extract(value, '$.board'), json_extract(value, '$.segment'), json_extract(value, '$.playerId'), json_extract(value, '$.callsign'), json_extract(value, '$.score')
             FROM json_each(?3)`,
        )
        .bind(c, n, JSON.stringify(plan.awards.slice(i, i + CHUNK))),
    );
  for (let i = 0; i < plan.fun.length; i += CHUNK)
    stmts.push(
      db
        .prepare(
          `INSERT INTO fun_award_results (contest_id, revision, kind, seq, player_id, callsign, measure, figure, joint)
           SELECT ?1, ?2, json_extract(value, '$.kind'), json_extract(value, '$.seq'), json_extract(value, '$.playerId'), json_extract(value, '$.callsign'),
                  json_extract(value, '$.measure'), json_extract(value, '$.figure'), json_extract(value, '$.joint')
             FROM json_each(?3)`,
        )
        .bind(c, n, JSON.stringify(plan.fun.slice(i, i + CHUNK).map((f) => ({ ...f, joint: f.joint ? 1 : 0 })))),
    );
  const fresh = plan.certificates.filter((x) => !x.carried);
  for (let i = 0; i < fresh.length; i += CHUNK)
    stmts.push(
      db
        .prepare(
          `INSERT INTO certificates (ref, contest_id, revision, player_id, callsign, kind, award_id, place)
           SELECT json_extract(value, '$.ref'), ?1, ?2, json_extract(value, '$.playerId'), json_extract(value, '$.callsign'), json_extract(value, '$.kind'),
                  json_extract(value, '$.awardId'), json_extract(value, '$.place')
             FROM json_each(?3)`,
        )
        .bind(c, n, JSON.stringify(fresh.slice(i, i + CHUNK))),
    );
  for (let i = 0; i < stmts.length; i += 40) await db.batch(stmts.slice(i, i + 40));
}

export interface PublishInput {
  kind: 'final' | 'correction';
  actor: string;
  reason: string;
  note: string | null;
  now: number;
  /** Adjustment ids this revision publishes. */
  adjustments: number[];
}

/** One batch: the revision row (readers see it from now), status, changelog, audit, versions. */
export async function publishRevision(db: D1Database, plan: RevisionPlan, input: PublishInput): Promise<void> {
  const { contestId: c, revision: n } = plan;
  const row = await contestRow(db, c);
  const versions = canonicalJson(await versionsInForce(createD1RefStore(db), c, input.now));
  const text = input.kind === 'final' ? 'Results published.' : `Results corrected (revision ${n}): ${input.note ?? ''}`.trim();
  await db.batch([
    db
      .prepare(
        `INSERT INTO result_revisions (contest_id, revision, kind, published_at, published_by, reason, note, versions_json, engine_version, rules_hash)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
      )
      .bind(c, n, input.kind, input.now, `organiser:${input.actor}`, input.reason, input.note, versions, ENGINE_VERSION, row.rules_hash),
    ...(input.kind === 'final'
      ? [db.prepare("UPDATE contests SET status = 'final', updated_at = ?2 WHERE id = ?1 AND status = 'judging'").bind(c, input.now)]
      : []),
    db
      .prepare('UPDATE adjustments SET published_in = ?2 WHERE contest_id = ?1 AND id IN (SELECT value FROM json_each(?3))')
      .bind(c, n, JSON.stringify(input.adjustments)),
    db
      .prepare('UPDATE certificates SET superseded_in = ?2 WHERE contest_id = ?1 AND ref IN (SELECT value FROM json_each(?3))')
      .bind(c, n, JSON.stringify(plan.superseded)),
    db
      .prepare("INSERT INTO changelog_entries (contest_id, at, kind, text, detail_json) VALUES (?1, ?2, 'results', ?3, ?4)")
      .bind(c, input.now, text, JSON.stringify({ revision: n })),
    db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(
        input.now,
        `organiser:${input.actor}`,
        input.kind === 'final' ? 'results.finalise' : 'results.correct',
        c,
        input.reason,
        JSON.stringify({ revision: n, rows: plan.rows.length, awards: plan.awards.length, certificates: plan.certificates.length, funAwards: plan.fun.length }),
      ),
    bumpScoresStmt(db, c, input.now),
    bumpSiteStmt(db, 'hall-of-fame', input.now),
  ]);
}

/** Why the contest can't be finalised now, or an empty list. */
export async function finaliseBlockers(db: D1Database, contestId: string): Promise<string[]> {
  const row = await contestRow(db, contestId);
  const out: string[] = [];
  if (row.status !== 'judging') out.push(`${row.title} is ${row.status}; only a contest in judging can be finalised.`);
  const jobs = (await db
    .prepare("SELECT COUNT(*) AS n FROM scoring_jobs WHERE contest_id = ?1 AND status IN ('pending', 'running')")
    .bind(contestId)
    .first<{ n: number }>())!.n;
  if (jobs > 0) out.push(`${jobs} re-scoring job(s) are still running; finish them first (npm run scoring -- step).`);
  return out;
}

/** Builds, writes and publishes revision 1, moving the contest from judging to final (FR-005, FR-015). */
export async function finalise(
  db: D1Database,
  input: { contestId: string; actor: string; reason: string; now: number; newRef?: () => string },
): Promise<RevisionPlan> {
  const blockers = await finaliseBlockers(db, input.contestId);
  if (blockers.length) throw new AdjustError('CANNOT_FINALISE', blockers.join(' '));
  const plan = await buildRevision(db, input.contestId, 1, { now: input.now, ...(input.newRef ? { newRef: input.newRef } : {}) });
  await writeRevision(db, plan);
  const ids = (
    await db
      .prepare("SELECT id FROM adjustments WHERE contest_id = ?1 AND phase = 'judging' AND undone_at IS NULL AND published_in IS NULL")
      .bind(input.contestId)
      .all<{ id: number }>()
  ).results.map((r) => r.id);
  await publishRevision(db, plan, { kind: 'final', actor: input.actor, reason: input.reason, note: null, now: input.now, adjustments: ids });
  return plan;
}
