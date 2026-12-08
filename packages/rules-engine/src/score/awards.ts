/**
 * allocateAwards (FR-052): in document order, each award goes to the top `places` eligible
 * entrants of its leaderboard. Eligible = at least `minimumScore` (default 1) and, under
 * `oneAwardPerEntrant`, not already holding an award, so a skipped award passes to the next
 * entrant in line. Entrants tied at the cut-off share the award. Places nobody reaches are
 * reported as "not awarded" (entrantId null).
 *
 * explainAwards (007 research R6) runs the same allocation and also records every decision: each
 * place with its winners, each entrant skipped before the places were filled and why, and each
 * place not awarded and why. Both come from one implementation, so they can't disagree.
 */
import type { CompiledContest } from '../compile/compile.js';
import type { AwardResult, Standing } from '../types.js';

export type AwardSkip =
  { entrantId: string; reason: 'holds-award'; award: string } | { entrantId: string; reason: 'below-minimum'; score: number; minimum: number };

export interface AwardDecision {
  awardId: string;
  title: string;
  board: string;
  places: { place: number; shared: boolean; winners: { entrantId: string; score: number }[] }[];
  skipped: AwardSkip[];
  notAwarded: { place: number; reason: 'no-eligible-entrant' }[];
}

export function allocateAwards(cc: CompiledContest, standings: Record<string, Standing[]>): AwardResult[] {
  return allocate(cc, standings, null);
}

export function explainAwards(cc: CompiledContest, standings: Record<string, Standing[]>): { results: AwardResult[]; awards: AwardDecision[] } {
  const awards: AwardDecision[] = [];
  return { results: allocate(cc, standings, awards), awards };
}

function allocate(cc: CompiledContest, standings: Record<string, Standing[]>, log: AwardDecision[] | null): AwardResult[] {
  const oneEach = cc.contest.awardPolicy?.oneAwardPerEntrant === true;
  /** Entrant → the first award they hold. */
  const holders = new Map<string, string>();
  const out: AwardResult[] = [];
  for (const award of cc.contest.awards ?? []) {
    const min = award.minimumScore ?? 1;
    const ordered = [...(standings[award.leaderboard] ?? [])].sort(
      (a, b) => a.rank - b.rank || (a.entrantId < b.entrantId ? -1 : a.entrantId > b.entrantId ? 1 : 0),
    );
    const skipped: AwardSkip[] = [];
    const won: AwardResult[] = [];
    let place = 0;
    let prevRank: number | null = null;
    let count = 0;
    for (const s of ordered) {
      if (s.score.total < min) {
        // Ranks put higher scores first, so nobody after this entrant reaches the minimum either.
        if (count < award.places) skipped.push({ entrantId: s.entrantId, reason: 'below-minimum', score: s.score.total, minimum: min });
        break;
      }
      if (oneEach && holders.has(s.entrantId)) {
        if (count < award.places) skipped.push({ entrantId: s.entrantId, reason: 'holds-award', award: holders.get(s.entrantId)! });
        continue;
      }
      const p = count > 0 && s.rank === prevRank ? place : count + 1;
      if (p > award.places) break;
      place = p;
      prevRank = s.rank;
      count++;
      won.push({ awardId: award.id, title: award.title, board: award.leaderboard, place: p, entrantId: s.entrantId, score: s.score.total });
    }
    const missing: number[] = [];
    for (let p = won.length + 1; p <= award.places; p++) {
      missing.push(p);
      won.push({ awardId: award.id, title: award.title, board: award.leaderboard, place: p, entrantId: null, score: null });
    }
    for (const w of won) if (w.entrantId && !holders.has(w.entrantId)) holders.set(w.entrantId, award.id);
    out.push(...won);
    if (log) {
      const byPlace = new Map<number, { entrantId: string; score: number }[]>();
      for (const w of won) if (w.entrantId) (byPlace.get(w.place) ?? byPlace.set(w.place, []).get(w.place)!).push({ entrantId: w.entrantId, score: w.score! });
      log.push({
        awardId: award.id,
        title: award.title,
        board: award.leaderboard,
        places: [...byPlace].map(([p, winners]) => ({ place: p, shared: winners.length > 1, winners })),
        skipped,
        notAwarded: missing.map((p) => ({ place: p, reason: 'no-eligible-entrant' as const })),
      });
    }
  }
  return out;
}
