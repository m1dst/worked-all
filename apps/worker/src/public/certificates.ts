/**
 * Certificates and their verification (007 US5; FR-026–FR-029; research R10, R12). An award
 * certificate is public; a participation certificate is shown only to its entrant (anyone else
 * gets "not found", so its existence isn't revealed). Verification is public and states only what
 * the final tables already show.
 */
import { FUN_KINDS } from '@worked-all/rules-engine';
import { loadSettings } from '../settings.js';
import { certificateTheme, type CertificateTheme } from './theme.js';
import { normaliseRef, REF } from '../results/certificates.js';

type Kind = 'award' | 'participation' | 'fun';

const funLabel = (kind: string | null) => FUN_KINDS.find((k) => k.id === kind)?.label ?? kind;

export interface CertificateView {
  ref: string;
  kind: Kind;
  club: string;
  contest: { id: string; title: string };
  callsign: string;
  award: string | null;
  place: number | null;
  score: number | null;
  boards: { title: string; rank: number; total: number }[] | null;
  revision: number;
  publishedAt: string;
  supersededIn: number | null;
  /** 026: a fun certificate's figure line, whether it's shared, and that it's unofficial. */
  figure?: string;
  joint?: boolean;
  unofficial?: true;
  /** 026 (US6): the design, from the contest's rules. */
  theme: CertificateTheme;
}

interface CertRow {
  ref: string;
  contest_id: string;
  revision: number;
  player_id: number;
  callsign: string;
  kind: Kind;
  award_id: string | null;
  place: number | null;
  superseded_in: number | null;
  title: string;
  rules_json: string;
  published_at: number;
}

async function certRow(db: D1Database, ref: string): Promise<CertRow | null> {
  const r = normaliseRef(ref);
  if (!REF.test(r)) return null;
  return db
    .prepare(
      `SELECT k.ref, k.contest_id, k.revision, k.player_id, k.callsign, k.kind, k.award_id, k.place, k.superseded_in, c.title, c.rules_json, v.published_at
         FROM certificates k JOIN contests c ON c.id = k.contest_id JOIN result_revisions v ON v.contest_id = k.contest_id AND v.revision = k.revision
        WHERE k.ref = ?1`,
    )
    .bind(r)
    .first<CertRow>();
}

/** The revision a certificate's content is read from: the last one it was in force in. */
const contentRevision = (k: CertRow, current: number) => (k.superseded_in !== null ? k.superseded_in - 1 : current);

async function currentRevisionOf(db: D1Database, contestId: string): Promise<number> {
  return (await db.prepare('SELECT MAX(revision) AS r FROM result_revisions WHERE contest_id = ?1').bind(contestId).first<{ r: number }>())!.r;
}

interface Details {
  award: string | null;
  score: number | null;
  boards: CertificateView['boards'];
  fun?: { figure: string; joint: boolean } | null;
}

async function details(db: D1Database, k: CertRow, n: number): Promise<Details> {
  if (k.kind === 'fun') {
    const f = await db
      .prepare('SELECT figure, joint FROM fun_award_results WHERE contest_id = ?1 AND revision = ?2 AND kind = ?3 AND player_id = ?4')
      .bind(k.contest_id, n, k.award_id, k.player_id)
      .first<{ figure: string; joint: number }>();
    return { award: funLabel(k.award_id), score: null, boards: null, fun: f ? { figure: f.figure, joint: f.joint === 1 } : null };
  }
  if (k.kind === 'award') {
    const a = await db
      .prepare('SELECT title, score FROM award_results WHERE contest_id = ?1 AND revision = ?2 AND award_id = ?3 AND place = ?4 AND player_id = ?5')
      .bind(k.contest_id, n, k.award_id, k.place, k.player_id)
      .first<{ title: string; score: number }>();
    return { award: a?.title ?? k.award_id, score: a?.score ?? null, boards: null };
  }
  const rules = JSON.parse(k.rules_json) as { leaderboards: { id: string; title: string }[] };
  const rows = (
    await db
      .prepare('SELECT board, rank, total FROM result_rows WHERE contest_id = ?1 AND revision = ?2 AND player_id = ?3')
      .bind(k.contest_id, n, k.player_id)
      .all<{ board: string; rank: number; total: number }>()
  ).results;
  const order = rules.leaderboards.map((b) => b.id);
  const boards = rows
    .sort((a, b) => order.indexOf(a.board) - order.indexOf(b.board))
    .map((r) => ({ title: rules.leaderboards.find((b) => b.id === r.board)?.title ?? r.board, rank: r.rank, total: r.total }));
  return { award: null, score: boards[0]?.total ?? null, boards };
}

/** A certificate, or null when it doesn't exist or this viewer may not see it. */
export async function certificateView(db: D1Database, ref: string, viewer: number | null): Promise<CertificateView | null> {
  const k = await certRow(db, ref);
  if (!k) return null;
  if (k.kind === 'participation' && viewer !== k.player_id) return null;
  const n = contentRevision(k, await currentRevisionOf(db, k.contest_id));
  const [d, settings] = await Promise.all([details(db, k, n), loadSettings(db)]);
  return {
    ref: k.ref,
    kind: k.kind,
    club: settings.clubName,
    contest: { id: k.contest_id, title: k.title },
    callsign: k.callsign,
    award: d.award,
    place: k.place,
    score: d.score,
    boards: d.boards,
    revision: k.revision,
    publishedAt: new Date(k.published_at * 1000).toISOString(),
    supersededIn: k.superseded_in,
    ...(k.kind === 'fun' ? { figure: d.fun?.figure ?? '', joint: d.fun?.joint ?? false, unofficial: true as const } : {}),
    theme: certificateTheme(JSON.parse(k.rules_json)),
  };
}

export type VerifyView =
  | { ref: string; valid: false }
  | {
      ref: string;
      valid: true;
      kind: Kind;
      contest: string;
      callsign: string;
      award: string | null;
      place: number | null;
      score: number | null;
      boards: { title: string; rank: number; total: number }[] | null;
      revision: number;
      current: { revision: number; same: boolean; result?: string };
      figure?: string;
      joint?: boolean;
      unofficial?: true;
    };

/** Public verification: what a certificate states, and whether a later revision changed it. */
export async function verifyView(db: D1Database, ref: string): Promise<VerifyView> {
  const k = await certRow(db, ref);
  if (!k) return { ref: normaliseRef(ref), valid: false };
  const current = await currentRevisionOf(db, k.contest_id);
  const d = await details(db, k, contentRevision(k, current));
  let result: string | undefined;
  if (k.superseded_in !== null) {
    if (k.kind === 'fun') {
      const now = await db
        .prepare('SELECT figure FROM fun_award_results WHERE contest_id = ?1 AND revision = ?2 AND kind = ?3 AND player_id = ?4')
        .bind(k.contest_id, current, k.award_id, k.player_id)
        .first<{ figure: string }>();
      result = now ? `${k.callsign} still holds this fun award: ${now.figure}.` : `${k.callsign} no longer holds this fun award.`;
    } else if (k.kind === 'award') {
      const now = await db
        .prepare('SELECT place FROM award_results WHERE contest_id = ?1 AND revision = ?2 AND award_id = ?3 AND player_id = ?4')
        .bind(k.contest_id, current, k.award_id, k.player_id)
        .first<{ place: number }>();
      result = now ? `${k.callsign} now holds place ${now.place} of ${d.award}.` : `${k.callsign} no longer holds this award.`;
    } else result = `${k.callsign}'s results changed in revision ${k.superseded_in}.`;
  }
  return {
    ref: k.ref,
    valid: true,
    kind: k.kind,
    contest: k.title,
    callsign: k.callsign,
    award: d.award,
    place: k.place,
    score: d.score,
    boards: d.boards,
    revision: k.revision,
    current: { revision: current, same: k.superseded_in === null, ...(result ? { result } : {}) },
    ...(k.kind === 'fun' ? { figure: d.fun?.figure ?? '', joint: d.fun?.joint ?? false, unofficial: true as const } : {}),
  };
}

/** 026 (FR-010): every fun certificate in force in the contest's current revision, in kind order; null before final. */
export async function funCertificates(
  db: D1Database,
  contestId: string,
): Promise<{ contest: { id: string; title: string }; revision: number; certificates: CertificateView[] } | null> {
  const head = await db
    .prepare('SELECT c.title, MAX(v.revision) AS n FROM contests c JOIN result_revisions v ON v.contest_id = c.id WHERE c.id = ?1 GROUP BY c.id')
    .bind(contestId)
    .first<{ title: string; n: number }>();
  if (!head) return null;
  const refs = (
    await db
      .prepare(
        "SELECT ref, award_id, callsign FROM certificates WHERE contest_id = ?1 AND kind = 'fun' AND revision <= ?2 AND (superseded_in IS NULL OR superseded_in > ?2)",
      )
      .bind(contestId, head.n)
      .all<{ ref: string; award_id: string; callsign: string }>()
  ).results;
  const order = (id: string) => FUN_KINDS.findIndex((k) => k.id === id);
  refs.sort((a, b) => order(a.award_id) - order(b.award_id) || (a.callsign < b.callsign ? -1 : a.callsign > b.callsign ? 1 : 0));
  const certificates: CertificateView[] = [];
  for (const r of refs) {
    const v = await certificateView(db, r.ref, null);
    if (v) certificates.push(v);
  }
  return { contest: { id: contestId, title: head.title }, revision: head.n, certificates };
}

/** The signed-in entrant's certificates in force in a contest's current revision. */
export async function myCertificates(
  db: D1Database,
  contestId: string,
  playerId: number,
): Promise<{ ref: string; kind: string; award: string | null; place: number | null }[]> {
  const n = (await db.prepare('SELECT MAX(revision) AS r FROM result_revisions WHERE contest_id = ?1').bind(contestId).first<{ r: number | null }>())?.r;
  if (!n) return [];
  return (
    await db
      .prepare(
        `SELECT k.ref, k.kind, a.title AS award, k.place, k.award_id FROM certificates k
           LEFT JOIN award_results a ON a.contest_id = k.contest_id AND a.revision = ?2 AND a.award_id = k.award_id AND a.place = k.place AND a.player_id = k.player_id
          WHERE k.player_id = ?3 AND k.contest_id = ?1 AND k.revision <= ?2 AND (k.superseded_in IS NULL OR k.superseded_in > ?2)
          ORDER BY k.kind, k.award_id`,
      )
      .bind(contestId, n, playerId)
      .all<{ ref: string; kind: string; award: string | null; place: number | null; award_id?: string }>()
  ).results.map(({ award_id, ...c }) => (c.kind === 'fun' ? { ...c, award: funLabel(award_id ?? null) } : c));
}
