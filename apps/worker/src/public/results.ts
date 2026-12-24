/**
 * Public results (007 US4; FR-021–FR-025; contracts/http-api.md; research R8, R11). Everything comes
 * from a published revision's record: podiums, per-segment winners, the board list and adjustments
 * (effect and public reason only, never a private note). Board tables are a separate request.
 */
import { awardsInShowingOrder } from './award-order.js';
import { FUN_KINDS, type Contest } from '@worked-all/rules-engine';
import { effectText } from '../results/adjust.js';
import { CERTS_IN } from '../results/finalise.js';
import { AVATAR_JOIN, breakdownColumns, columnOrder, detailParts, tookPart } from './boards.js';
import { publicSecrets } from '../contests/secrets.js';
import { addBestFlags, periodView, type BoardBonuses, type RowDetail } from './period-detail.js';
import type { RefStore } from '../refdata/d1-store.js';
import { HOME_JOIN, homeFlag } from './countries.js';

export interface ResultsView {
  contest: { id: string; title: string; status: string };
  revision: { number: number; kind: 'final' | 'correction'; publishedAt: string; note: string | null };
  revisions: { number: number; kind: 'final' | 'correction'; publishedAt: string; note: string | null }[];
  awards: {
    id: string;
    title: string;
    board: string;
    segment: string | null;
    places: { place: number; shared: boolean; winners: { callsign: string; flag?: string; score: number; certificate: string | null }[] }[];
  }[];
  boards: { id: string; title: string; segment: string | null; entrants: number }[];
  segments: { id: string; title: string; winners: { award: string; callsign: string; flag?: string }[] }[];
  adjustments: { callsign: string; board: string | null; kind: string; effect: string; reason: string; revision: number }[];
  /** 026 (FR-011): the revision's unofficial fun awards, in table order; empty when off. */
  funAwards: { kind: string; label: string; winners: { callsign: string; flag?: string; certificate: string | null }[]; figure: string; joint: boolean }[];
}

export type ResultsState = { published: false; status: string; uploadsCloseAt: string } | { published: true; contest: Contest; title: string; status: string };

const iso = (t: number) => new Date(t * 1000).toISOString();

/** Whether a contest has published results (one query), or null when it isn't public. */
export async function resultsState(db: D1Database, contestId: string): Promise<ResultsState | null> {
  const row = await db
    .prepare(
      `SELECT c.title, c.status, c.rules_json, c.uploads_close_at, (SELECT MAX(revision) FROM result_revisions r WHERE r.contest_id = c.id) AS rev
         FROM contests c WHERE c.id = ?1 AND c.status <> 'draft'`,
    )
    .bind(contestId)
    .first<{ title: string; status: string; rules_json: string; uploads_close_at: number; rev: number | null }>();
  if (!row) return null;
  if (row.rev === null) return { published: false, status: row.status, uploadsCloseAt: iso(row.uploads_close_at) };
  return { published: true, contest: JSON.parse(row.rules_json) as Contest, title: row.title, status: row.status };
}

/** A revision's results (the current one by default), or null when there's no such revision. */
export async function resultsView(
  db: D1Database,
  contestId: string,
  contest: Contest,
  title: string,
  status: string,
  revision?: number,
): Promise<ResultsView | null> {
  const revisions = (
    await db
      .prepare('SELECT revision, kind, published_at, note FROM result_revisions WHERE contest_id = ?1 ORDER BY revision')
      .bind(contestId)
      .all<{ revision: number; kind: 'final' | 'correction'; published_at: number; note: string | null }>()
  ).results.map((r) => ({ number: r.revision, kind: r.kind, publishedAt: iso(r.published_at), note: r.note }));
  const n = revision ?? revisions.at(-1)?.number;
  const current = revisions.find((r) => r.number === n);
  if (!current) return null;
  const [awards, certs, counts, adjs, funRows, funCerts] = await db.batch([
    db
      .prepare(
        `SELECT r.award_id, r.title, r.board, r.segment, r.place, r.seq, r.player_id, r.callsign, r.score, he.home_entity AS home
           FROM award_results r ${HOME_JOIN} WHERE r.contest_id = ?1 AND r.revision = ?2 ORDER BY r.place, r.seq`,
      )
      .bind(contestId, n),
    db.prepare(`SELECT ref, player_id, award_id, place FROM certificates WHERE kind = 'award' AND ${CERTS_IN}`).bind(contestId, n),
    // A period's count leaves out entrants who didn't take part in it, as its table does (tookPart).
    db
      .prepare(
        `SELECT board, COUNT(*) AS n,
                SUM(CASE WHEN total <> 0 OR EXISTS (SELECT 1 FROM json_each(breakdown_json) WHERE value <> 0) THEN 1 ELSE 0 END) AS took
           FROM result_rows WHERE contest_id = ?1 AND revision = ?2 GROUP BY board`,
      )
      .bind(contestId, n),
    db
      .prepare(
        // 040 (research R11): the callsign the revision published for the entrant, so a later primary
        // switch doesn't put a second callsign in the table; the live one only if they have no row.
        `SELECT COALESCE((SELECT r.callsign FROM result_rows r WHERE r.contest_id = a.contest_id AND r.revision = ?2 AND r.player_id = a.player_id LIMIT 1), p.callsign) AS callsign,
                a.kind, a.board, a.amount, a.public_reason, a.published_in
           FROM adjustments a JOIN players p ON p.id = a.player_id
          WHERE a.contest_id = ?1 AND a.published_in IS NOT NULL AND a.published_in <= ?2 AND a.undone_at IS NULL ORDER BY a.published_in, a.id`,
      )
      .bind(contestId, n),
    db
      .prepare(
        `SELECT r.kind, r.player_id, r.callsign, r.figure, r.joint, he.home_entity AS home
           FROM fun_award_results r ${HOME_JOIN} WHERE r.contest_id = ?1 AND r.revision = ?2 ORDER BY r.kind, r.callsign`,
      )
      .bind(contestId, n),
    db.prepare(`SELECT ref, player_id, award_id FROM certificates WHERE kind = 'fun' AND ${CERTS_IN}`).bind(contestId, n),
  ]);
  type AwardRow = {
    award_id: string;
    title: string;
    board: string;
    segment: string | null;
    place: number;
    seq: number;
    player_id: number | null;
    callsign: string | null;
    score: number | null;
    home: string | null;
  };
  const aw = awards!.results as AwardRow[];
  const ref = new Map(
    (certs!.results as { ref: string; player_id: number; award_id: string; place: number }[]).map((c) => [`${c.award_id}|${c.place}|${c.player_id}`, c.ref]),
  );
  const order = (contest.awards ?? []).map((a) => a.id);
  const inRulesOrder: ResultsView['awards'] = order
    .map((id) => aw.filter((a) => a.award_id === id))
    .filter((rows) => rows.length > 0)
    .map((rows) => {
      const places = [...new Set(rows.map((r) => r.place))].map((place) => {
        const winners = rows
          .filter((r) => r.place === place && r.player_id !== null)
          .map((r) => ({
            callsign: r.callsign!,
            ...homeFlag(r.home),
            score: r.score!,
            certificate: ref.get(`${r.award_id}|${r.place}|${r.player_id}`) ?? null,
          }));
        return { place, shared: winners.length > 1, winners };
      });
      return { id: rows[0]!.award_id, title: rows[0]!.title, board: rows[0]!.board, segment: rows[0]!.segment, places };
    });
  const view = awardsInShowingOrder(inRulesOrder, order);
  const segmentOf = new Map(contest.leaderboards.map((b) => [b.id, b.segment]));
  const n4 = new Map((counts!.results as { board: string; n: number; took: number }[]).map((x) => [x.board, segmentOf.get(x.board) ? x.took : x.n]));
  const visible = contest.leaderboards.filter((b) => !b.hidden);
  const boardTitle = (id: string) => contest.leaderboards.find((b) => b.id === id)?.title ?? id;
  const segments = (contest.period.segments ?? []).map((s) => ({
    id: s.id,
    title: s.title,
    winners: view
      .filter((a) => a.segment === s.id)
      .flatMap((a) =>
        a.places[0]?.place === 1 ? a.places[0].winners.map((w) => ({ award: a.title, callsign: w.callsign, ...(w.flag ? { flag: w.flag } : {}) })) : [],
      ),
  }));
  const funRef = new Map((funCerts!.results as { ref: string; player_id: number; award_id: string }[]).map((c) => [`${c.award_id}|${c.player_id}`, c.ref]));
  const fr = funRows!.results as { kind: string; player_id: number; callsign: string; figure: string; joint: number; home: string | null }[];
  const funAwards: ResultsView['funAwards'] = FUN_KINDS.map((k) => ({ k, rows: fr.filter((x) => x.kind === k.id) }))
    .filter(({ rows }) => rows.length > 0)
    .map(({ k, rows }) => ({
      kind: k.id,
      label: k.label,
      winners: rows.map((x) => ({ callsign: x.callsign, ...homeFlag(x.home), certificate: funRef.get(`${x.kind}|${x.player_id}`) ?? null })),
      figure: rows[0]!.figure,
      joint: rows.length > 1,
    }));
  return {
    contest: { id: contestId, title, status },
    funAwards,
    revision: current,
    revisions,
    awards: view,
    boards: visible.map((b) => ({ id: b.id, title: b.title, segment: b.segment ?? null, entrants: n4.get(b.id) ?? 0 })),
    segments,
    adjustments: (
      adjs!.results as {
        callsign: string;
        kind: 'disallow' | 'points' | 'disqualify';
        board: string | null;
        amount: number | null;
        public_reason: string;
        published_in: number;
      }[]
    ).map((a) => ({
      callsign: a.callsign,
      board: a.board,
      kind: a.kind,
      effect: effectText(a, boardTitle),
      reason: a.public_reason,
      revision: a.published_in,
    })),
  };
}

export interface ResultsBoardView {
  board: { id: string; title: string; breakdown: { key: string; label: string }[]; bonuses?: BoardBonuses };
  revision: number;
  rows: {
    rank: number;
    callsign: string;
    group: string | null;
    total: number;
    breakdown: Record<string, number>;
    adjustment: number;
    bonuses: { label: string; points: number }[];
    /** 027: the approved photo's version, or null for the badge. */
    avatar: number | null;
    /** 028: the entrant's flag; absent when they have no home country. */
    flag?: string;
    detail?: RowDetail;
  }[];
}

/** One visible board's final table in a revision (the current one by default), or null. */
export async function resultsBoardView(
  db: D1Database,
  contestId: string,
  contest: Contest,
  boardId: string,
  revision?: number,
  refStore?: RefStore,
): Promise<ResultsBoardView | null> {
  const v = await resultsBoardRows(db, contestId, contest, boardId, revision);
  if (v) await addBestFlags(refStore, v.rows);
  return v;
}

async function resultsBoardRows(db: D1Database, contestId: string, contest: Contest, boardId: string, revision?: number): Promise<ResultsBoardView | null> {
  const board = contest.leaderboards.find((b) => b.id === boardId && !b.hidden);
  if (!board) return null;
  const n =
    revision ??
    (await db.prepare('SELECT MAX(revision) AS r FROM result_revisions WHERE contest_id = ?1').bind(contestId).first<{ r: number | null }>())?.r ??
    null;
  if (n === null) return null;
  const exists = await db.prepare('SELECT 1 AS x FROM result_revisions WHERE contest_id = ?1 AND revision = ?2').bind(contestId, n).first();
  if (!exists) return null;
  const rows = (
    await db
      .prepare(
        `SELECT r.rank, r.callsign, r.grp, r.total, r.adjustment, r.breakdown_json, r.bonuses_json, av.id AS avatar, he.home_entity AS home, r.detail_json AS detail
           FROM result_rows r LEFT JOIN players p ON p.id = r.player_id ${AVATAR_JOIN} ${HOME_JOIN}
          WHERE r.contest_id = ?1 AND r.revision = ?2 AND r.board = ?3 ORDER BY r.rank, r.callsign`,
      )
      .bind(contestId, n, boardId)
      .all<{
        rank: number;
        callsign: string;
        grp: string | null;
        total: number;
        adjustment: number;
        breakdown_json: string;
        bonuses_json: string;
        avatar: number | null;
        home: string | null;
        detail: string | null;
      }>()
  ).results;
  const parsed = rows
    .map((r) => ({ ...r, breakdown: JSON.parse(r.breakdown_json) as Record<string, number> }))
    .filter((r) => tookPart(board, r.total, r.breakdown));
  const keys = columnOrder(
    contest,
    parsed.flatMap((r) => Object.keys(r.breakdown)),
  );
  // Results are final: every secret is shown; its revealed rules (if any) name secret bonuses.
  const parts = detailParts(periodView(contest, boardId, 'final', board.segment ? await publicSecrets(db, contest, Math.floor(Date.now() / 1000)) : null));
  return {
    board: { id: board.id, title: board.title, breakdown: breakdownColumns(contest, keys), ...parts.board },
    revision: n,
    rows: parsed.map((r) => ({
      rank: r.rank,
      callsign: r.callsign,
      group: contest.entry.groups ? r.grp : null,
      total: r.total,
      breakdown: r.breakdown,
      adjustment: r.adjustment,
      bonuses: (JSON.parse(r.bonuses_json) as { label: string; points: number }[]).map((b) => ({ label: b.label, points: b.points })),
      avatar: r.avatar ?? null,
      ...homeFlag(r.home),
      ...parts.row(r.detail),
    })),
  };
}
