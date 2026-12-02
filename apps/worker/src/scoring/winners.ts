/**
 * Winning credits (005 T011; research R5, ADR-0014). For every `board|key`, the credit with the
 * earliest contact, ties broken by the smaller fingerprint (engine `compareCredits`). A minimum
 * under a total order, so any upload order or batch split converges on a full rebuild.
 */
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { compareCredits, winnerKey, type CandidateCredit, type Scalar } from '@worked-all/rules-engine';

export type Winners = Map<string, CandidateCredit>;

/** Keeps, per `board|key`, the minimum by `(qsoAt, fingerprint)`. Mutates and returns `state`. */
export function mergeWinners(state: Winners, candidates: Iterable<CandidateCredit>): Winners {
  for (const c of candidates) {
    const k = winnerKey(c);
    const cur = state.get(k);
    if (!cur || compareCredits(c, cur) < 0) state.set(k, c);
  }
  return state;
}

const same = (a: CandidateCredit, b: CandidateCredit) =>
  a.qsoAt === b.qsoAt &&
  a.fingerprint === b.fingerprint &&
  a.call === b.call &&
  a.points === b.points &&
  (a.bucket ?? null) === (b.bucket ?? null) &&
  (a.multiplierLabel ?? null) === (b.multiplierLabel ?? null) &&
  canonicalJson(a.dims) === canonicalJson(b.dims);

export interface WinnersDiff {
  inserts: CandidateCredit[];
  updates: CandidateCredit[];
  deletes: { board: string; key: string }[];
}

/** What turns `stored` into `next`. Sorted by `board|key` so statements are deterministic. */
export function diffWinners(stored: Winners, next: Winners): WinnersDiff {
  const inserts: CandidateCredit[] = [];
  const updates: CandidateCredit[] = [];
  const deletes: { board: string; key: string }[] = [];
  for (const k of [...next.keys()].sort()) {
    const n = next.get(k)!;
    const s = stored.get(k);
    if (!s) inserts.push(n);
    else if (!same(s, n)) updates.push(n);
  }
  for (const k of [...stored.keys()].sort()) if (!next.has(k)) deletes.push({ board: stored.get(k)!.board, key: stored.get(k)!.key });
  return { inserts, updates, deletes };
}

/** The JSON row shape bound into `json_each`. */
function rows(credits: Iterable<CandidateCredit>) {
  return JSON.stringify(
    [...credits].map((c) => ({
      b: c.board,
      k: c.key,
      f: c.fingerprint,
      t: c.qsoAt,
      c: c.call,
      p: c.points,
      d: canonicalJson(c.dims),
      u: c.bucket ?? null,
      l: c.multiplierLabel ?? null,
    })),
  );
}

const INSERT_FROM_JSON = `INSERT INTO credits (contest_id, board, player_id, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label)
  SELECT ?1, json_extract(value, '$.b'), ?2, json_extract(value, '$.k'), json_extract(value, '$.f'), json_extract(value, '$.t'), json_extract(value, '$.c'),
         json_extract(value, '$.p'), json_extract(value, '$.d'), json_extract(value, '$.u'), json_extract(value, '$.l')
  FROM json_each(?3) WHERE true`;

const SET_ALL = `fingerprint = excluded.fingerprint, qso_at = excluded.qso_at, call = excluded.call, points = excluded.points,
  dims_json = excluded.dims_json, bucket = excluded.bucket, multiplier_label = excluded.multiplier_label`;

/**
 * Merges candidates into `credits` in one statement: a stored credit is replaced only by an
 * earlier contact, or an equally early one with a smaller fingerprint. Candidates are reduced to
 * one per key first. Returns null when there is nothing to write.
 */
export function upsertWinnersStmt(db: D1Database, contestId: string, playerId: number, candidates: Iterable<CandidateCredit>): D1PreparedStatement | null {
  const best = mergeWinners(new Map(), candidates);
  if (best.size === 0) return null;
  return db
    .prepare(
      `${INSERT_FROM_JSON}
       ON CONFLICT (contest_id, board, player_id, key) DO UPDATE SET ${SET_ALL}
       WHERE excluded.qso_at < credits.qso_at OR (excluded.qso_at = credits.qso_at AND excluded.fingerprint < credits.fingerprint)`,
    )
    .bind(contestId, playerId, rows([...best.keys()].sort().map((k) => best.get(k)!)));
}

/** Applies a diff unconditionally (a scoring job's final step). */
export function applyDiffStmts(db: D1Database, contestId: string, playerId: number, diff: WinnersDiff): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  if (diff.deletes.length)
    out.push(
      db
        .prepare(
          `DELETE FROM credits WHERE contest_id = ?1 AND player_id = ?2
             AND (board || '|' || key) IN (SELECT json_extract(value, '$.b') || '|' || json_extract(value, '$.k') FROM json_each(?3))`,
        )
        .bind(contestId, playerId, JSON.stringify(diff.deletes.map((d) => ({ b: d.board, k: d.key })))),
    );
  const write = [...diff.inserts, ...diff.updates];
  if (write.length)
    out.push(db.prepare(`${INSERT_FROM_JSON} ON CONFLICT (contest_id, board, player_id, key) DO UPDATE SET ${SET_ALL}`).bind(contestId, playerId, rows(write)));
  return out;
}

interface CreditRow {
  board: string;
  key: string;
  fingerprint: string;
  qso_at: number;
  call: string;
  points: number;
  dims_json: string;
  bucket: string | null;
  multiplier_label: string | null;
}

export function creditFromRow(r: CreditRow): CandidateCredit {
  return {
    board: r.board,
    key: r.key,
    qsoAt: r.qso_at,
    fingerprint: r.fingerprint,
    call: r.call,
    points: r.points,
    dims: JSON.parse(r.dims_json) as Record<string, Scalar>,
    ...(r.bucket !== null ? { bucket: r.bucket } : {}),
    ...(r.multiplier_label !== null ? { multiplierLabel: r.multiplier_label } : {}),
  };
}

/** The stored winners of one entrant in one contest (all boards). */
export async function storedWinners(db: D1Database, contestId: string, playerId: number): Promise<Winners> {
  const res = await db
    .prepare('SELECT board, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label FROM credits WHERE contest_id = ?1 AND player_id = ?2')
    .bind(contestId, playerId)
    .all<CreditRow>();
  const out: Winners = new Map();
  for (const r of res.results) {
    const c = creditFromRow(r);
    out.set(winnerKey(c), c);
  }
  return out;
}

/** Compact job state (data-model `scoring_jobs.state_json`). */
type Tuple = [number, string, string, number, Record<string, Scalar>, (string | null)?, (string | null)?];

export function encodeWinners(w: Winners): string {
  const o: Record<string, Tuple> = {};
  for (const k of [...w.keys()].sort()) {
    const c = w.get(k)!;
    o[k] = [c.qsoAt, c.fingerprint, c.call, c.points, c.dims, c.bucket ?? null, c.multiplierLabel ?? null];
  }
  return JSON.stringify(o);
}

export function decodeWinners(json: string | null): Winners {
  const out: Winners = new Map();
  if (!json) return out;
  for (const [k, t] of Object.entries(JSON.parse(json) as Record<string, Tuple>)) {
    const bar = k.indexOf('|');
    const [qsoAt, fingerprint, call, points, dims, bucket, label] = t;
    out.set(k, {
      board: k.slice(0, bar),
      key: k.slice(bar + 1),
      qsoAt,
      fingerprint,
      call,
      points,
      dims,
      ...(bucket ? { bucket } : {}),
      ...(label ? { multiplierLabel: label } : {}),
    });
  }
  return out;
}
