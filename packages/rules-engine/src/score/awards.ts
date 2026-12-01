/**
 * allocateAwards (FR-052): in document order, each award goes to the top `places` eligible
 * entrants of its leaderboard. Eligible = at least `minimumScore` (default 1) and, under
 * `oneAwardPerEntrant`, not already holding an award, so a skipped award passes to the next
 * entrant in line. Entrants tied at the cut-off share the award. Places nobody reaches are
 * reported as "not awarded" (entrantId null).
 */
import type { CompiledContest } from '../compile/compile.js';
import type { AwardResult, Standing } from '../types.js';

export function allocateAwards(cc: CompiledContest, standings: Record<string, Standing[]>): AwardResult[] {
  const oneEach = cc.contest.awardPolicy?.oneAwardPerEntrant === true;
  const holders = new Set<string>();
  const out: AwardResult[] = [];
  for (const award of cc.contest.awards ?? []) {
    const min = award.minimumScore ?? 1;
    const ordered = [...(standings[award.leaderboard] ?? [])].sort((a, b) => a.rank - b.rank || (a.entrantId < b.entrantId ? -1 : a.entrantId > b.entrantId ? 1 : 0));
    const eligible = ordered.filter((s) => s.score.total >= min && !(oneEach && holders.has(s.entrantId)));
    const won: AwardResult[] = [];
    let place = 0;
    for (let i = 0; i < eligible.length; i++) {
      const s = eligible[i]!;
      const p = i > 0 && s.rank === eligible[i - 1]!.rank ? place : i + 1;
      if (p > award.places) break;
      place = p;
      won.push({ awardId: award.id, title: award.title, board: award.leaderboard, place: p, entrantId: s.entrantId, score: s.score.total });
    }
    for (let p = won.length + 1; p <= award.places; p++) won.push({ awardId: award.id, title: award.title, board: award.leaderboard, place: p, entrantId: null, score: null });
    for (const w of won) if (w.entrantId) holders.add(w.entrantId);
    out.push(...won);
  }
  return out;
}
