/**
 * reduceBoard (research R4): combines an entrant's winning credits on one board into a Score.
 * Order-independent: sums, set sizes and maxima only; keys of `breakdown` are sorted so the
 * output is byte-identical however the credits arrive.
 */
import type { CompiledContest } from '../compile/compile.js';
import type { CandidateCredit, EntrantContext, Score } from '../types.js';

export function reduceBoard(cc: CompiledContest, boardId: string, winners: Iterable<CandidateCredit>, entrant: EntrantContext): Score {
  const board = cc.boards.find((b) => b.id === boardId);
  if (!board) throw new Error(`Unknown leaderboard "${boardId}"`);
  let total = 0;
  let credits = 0;
  let reachedAt: number | null = null;
  const entities = new Set<string>();
  const breakdown: Record<string, number> = {};
  for (const c of winners) {
    if (c.board !== boardId) continue;
    credits++;
    total += c.points;
    entities.add(String(c.dims.entity));
    if (c.points > 0 && (reachedAt === null || c.qsoAt > reachedAt)) reachedAt = c.qsoAt;
    if (board.breakdown.length) {
      const k = board.breakdown.map((d) => String(c.dims[d] ?? '—')).join(' · ');
      breakdown[k] = (breakdown[k] ?? 0) + c.points;
    }
  }
  const sorted: Record<string, number> = {};
  for (const k of Object.keys(breakdown).sort()) sorted[k] = breakdown[k]!;
  return { entrantId: entrant.entrantId, board: boardId, total, breakdown: sorted, entities: entities.size, bonuses: [], reachedAt, credits };
}
