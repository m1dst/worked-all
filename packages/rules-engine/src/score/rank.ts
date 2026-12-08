/**
 * rankBoard (FR-051): competition ranking (1, 1, 3) by the document's tie-break keys, score
 * always first. Entrants equal on every key share a rank and are listed by entrant id, so the
 * output never depends on input order.
 */
import type { CompiledContest } from '../compile/compile.js';
import { DEFAULT_TIE_BREAK, TIE_BREAKS, type RankInput, type TieBreakKey } from '../registry/tiebreaks.js';
import type { Epoch, Score, Standing } from '../types.js';

export interface RankContext {
  /** When each entrant first uploaded (for the `firstUploadAt:asc` tie-break). */
  firstUploadAt?: Record<string, Epoch | null>;
}

export function rankBoard(cc: CompiledContest, boardId: string, scores: Score[], ctx: RankContext = {}): Standing[] {
  const declared = (cc.contest.ranking?.tieBreak ?? DEFAULT_TIE_BREAK) as readonly TieBreakKey[];
  const keys: TieBreakKey[] = declared.includes('score:desc') ? [...declared] : ['score:desc', ...declared];
  const compareKeys = (a: RankInput, b: RankInput) => {
    for (const k of keys) {
      const d = TIE_BREAKS[k](a, b);
      if (d !== 0) return d;
    }
    return 0;
  };
  // firstToComplete (contest-wide bonus): the earliest completer(s) of the set gain the points.
  let boardScores = scores.filter((s) => s.board === boardId);
  for (const b of cc.contest.bonuses ?? []) {
    if (b.kind !== 'firstToComplete') continue;
    const times = boardScores.flatMap((s) => (s.completedAt === undefined ? [] : [s.completedAt]));
    if (!times.length) continue;
    const first = Math.min(...times);
    boardScores = boardScores.map((s) =>
      s.completedAt === first
        ? { ...s, total: s.total + b.points, bonuses: [...s.bonuses, { kind: 'firstToComplete', label: b.label, points: b.points, at: first }] }
        : s,
    );
  }
  const rows: RankInput[] = boardScores.map((score) => ({ score, firstUploadAt: ctx.firstUploadAt?.[score.entrantId] ?? null }));
  const id = (r: RankInput) => r.score.entrantId;
  rows.sort((a, b) => compareKeys(a, b) || (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0));

  const out: Standing[] = [];
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    const rank = prev && compareKeys(prev, r) === 0 ? out[i - 1]!.rank : i + 1;
    out.push({ entrantId: id(r), board: boardId, rank, score: r.score });
  });
  return out;
}
