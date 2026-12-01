/**
 * Merge (research R2): the earliest candidate wins each (board, key). The rule is a minimum under
 * a total order, so it is commutative and associative: any partition or ordering of uploads
 * converges to the same winners (engine-api invariants 1–2).
 */
import type { CandidateCredit } from '../types.js';

/** Total order: QSO time, then fingerprint (code-unit order, never locale order). */
export function compareCredits(a: CandidateCredit, b: CandidateCredit): number {
  if (a.qsoAt !== b.qsoAt) return a.qsoAt - b.qsoAt;
  return a.fingerprint < b.fingerprint ? -1 : a.fingerprint > b.fingerprint ? 1 : 0;
}

export const winnerKey = (c: Pick<CandidateCredit, 'board' | 'key'>) => `${c.board}|${c.key}`;

export function winnersOf(candidates: Iterable<CandidateCredit>): Map<string, CandidateCredit> {
  const out = new Map<string, CandidateCredit>();
  for (const c of candidates) {
    const k = winnerKey(c);
    const cur = out.get(k);
    if (!cur || compareCredits(c, cur) < 0) out.set(k, c);
  }
  return out;
}
