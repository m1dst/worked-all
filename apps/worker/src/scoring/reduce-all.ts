/**
 * Every board's score for one entrant from their winning credits (005 T023): pure, with no
 * database or cache code, so the Worker, 008's preview and the playground (010) share it.
 * Boards the entrant isn't on are skipped, and an entrant with no credits has no scores (every
 * path, incremental or rebuild, applies this rule).
 */
import {
  boardDetail,
  isOnBoard,
  reduceBoard,
  type CandidateCredit,
  type CompiledContest,
  type EntrantContext,
  type PeriodDetail,
  type Score,
} from '@worked-all/rules-engine';

export interface ReducedScores {
  /** Board id → total, for the boards the entrant is on. */
  score: Record<string, number>;
  scores: Score[];
  /** 034: board id → the period's detail, for the period boards that carry one. */
  detail?: Record<string, PeriodDetail>;
}

export function reduceAll(sc: { cc: CompiledContest }, winners: ReadonlyMap<string, CandidateCredit>, entrant: EntrantContext): ReducedScores {
  const scores: Score[] = [];
  const score: Record<string, number> = {};
  const detail: Record<string, PeriodDetail> = {};
  if (winners.size === 0) return { score, scores };
  for (const b of sc.cc.contest.leaderboards) {
    if (!isOnBoard(sc.cc, b.id, entrant)) continue;
    const s = reduceBoard(sc.cc, b.id, winners.values(), entrant);
    scores.push(s);
    score[b.id] = s.total;
    const d = boardDetail(sc.cc.contest, b.id, winners.values());
    if (d) detail[b.id] = d;
  }
  return { score, scores, detail };
}
