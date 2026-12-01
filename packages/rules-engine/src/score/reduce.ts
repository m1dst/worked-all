/**
 * reduceBoard (research R4): combines an entrant's winning credits on one board into a Score.
 * Order-independent: sums, set sizes, minima and maxima only, with explicit tie-breaks, and
 * `breakdown` keys sorted, so the output is byte-identical however the credits arrive.
 *
 * - sum: total of credit points.
 * - best { per, take }: in each bucket, the `take` best credits (points ↓, time ↑, fingerprint ↑).
 * - count { of }: number of distinct values of `of`.
 * - times { distinct }: the total is multiplied by the number of distinct values of that dimension.
 * - bonuses: completeSet (optionally per dimension) and workedList are added here;
 *   firstToComplete is contest-wide and applied in rankBoard.
 */
import { baseCallsign } from '@sdarc/radio-kit/ham';
import type { CompiledContest } from '../compile/compile.js';
import type { BonusAward, CandidateCredit, EntrantContext, Epoch, Score } from '../types.js';
import { compareCredits } from './merge.js';

const dimOf = (c: CandidateCredit, d: string) => (d === 'entity' ? c.dims.entity : c.dims[d === 'day' ? 'date' : d]);

/** For each distinct value of `key`, the earliest time it was collected. */
function firstSeen(credits: CandidateCredit[], key: (c: CandidateCredit) => unknown): Map<string, Epoch> {
  const out = new Map<string, Epoch>();
  for (const c of credits) {
    const k = key(c);
    if (k === undefined) continue;
    const s = String(k);
    const prev = out.get(s);
    if (prev === undefined || c.qsoAt < prev) out.set(s, c.qsoAt);
  }
  return out;
}

const maxOf = (xs: Iterable<number>): Epoch | null => {
  let m: number | null = null;
  for (const x of xs) if (m === null || x > m) m = x;
  return m;
};

/** Time a set was completed (latest first-collection among its members), or null if incomplete. */
function completion(members: Iterable<unknown>, seen: Map<string, Epoch>): Epoch | null {
  let at: Epoch | null = null;
  let any = false;
  for (const m of members) {
    any = true;
    const t = seen.get(String(m));
    if (t === undefined) return null;
    if (at === null || t > at) at = t;
  }
  return any ? at : null;
}

function groupBy(credits: CandidateCredit[], key: (c: CandidateCredit) => unknown): Map<string, CandidateCredit[]> {
  const out = new Map<string, CandidateCredit[]>();
  for (const c of credits) {
    const k = String(key(c));
    const list = out.get(k);
    if (list) list.push(c);
    else out.set(k, [c]);
  }
  return out;
}

export function reduceBoard(cc: CompiledContest, boardId: string, winners: Iterable<CandidateCredit>, entrant: EntrantContext): Score {
  const board = cc.boards.find((b) => b.id === boardId);
  if (!board) throw new Error(`Unknown leaderboard "${boardId}"`);
  const all = [...winners].filter((c) => c.board === boardId).sort(compareCredits);
  const agg = board.aggregate;

  // Which credits count towards the total.
  let selected = all;
  if (agg.kind === 'best') {
    const byPoints = (a: CandidateCredit, b: CandidateCredit) => b.points - a.points || compareCredits(a, b);
    selected = [...groupBy(all, (c) => c.bucket).values()].flatMap((g) => [...g].sort(byPoints).slice(0, agg.take)).sort(compareCredits);
  }

  // ADR-0006: credits in a group that reaches `minCredits` have their points multiplied.
  const gm = agg.kind !== 'count' ? agg.groupMultiplier : undefined;
  const boosted = new Set<CandidateCredit>();
  if (gm) for (const g of groupBy(selected, (c) => gm.per.map((d) => String(dimOf(c, d))).join('|')).values()) if (g.length >= gm.minCredits) g.forEach((c) => boosted.add(c));
  const pts = (c: CandidateCredit) => (boosted.has(c) ? c.points * gm!.times : c.points);

  let total: number;
  let reachedAt: Epoch | null;
  const breakdown: Record<string, number> = {};
  const breakdownKey = (c: CandidateCredit) => board.breakdown.map((d) => String(dimOf(c, d) ?? '—')).join(' · ');
  if (agg.kind === 'count') {
    const seen = firstSeen(all, (c) => dimOf(c, agg.of));
    total = seen.size;
    reachedAt = maxOf(seen.values());
    if (board.breakdown.length) for (const [k, g] of groupBy(all, breakdownKey)) breakdown[k] = firstSeen(g, (c) => dimOf(c, agg.of)).size;
  } else {
    total = selected.reduce((sum, c) => sum + pts(c), 0);
    reachedAt = maxOf(selected.filter((c) => c.points > 0).map((c) => c.qsoAt));
    if (board.breakdown.length) for (const c of selected) breakdown[breakdownKey(c)] = (breakdown[breakdownKey(c)] ?? 0) + pts(c);
  }
  if (agg.times) {
    const seen = firstSeen(agg.kind === 'count' ? all : selected, (c) => dimOf(c, agg.times!.distinct));
    total *= seen.size;
    const t = maxOf(seen.values());
    if (t !== null && (reachedAt === null || t > reachedAt)) reachedAt = t;
  }

  // Bonuses computed per entrant.
  const bonuses: BonusAward[] = [];
  let completedAt: Epoch | undefined;
  const members = cc.validSet?.members ?? null;
  if (members) {
    const at = completion(members, firstSeen(all, (c) => c.dims.entity));
    if (at !== null) completedAt = at;
  }
  for (const b of cc.bonuses) {
    if (b.kind === 'firstToComplete') continue;
    const target: Iterable<unknown> | null =
      b.kind === 'completeSet' ? members : (cc.ref.lists[b.list]?.entries.filter((e) => e.validTo === undefined).map((e) => e.value) ?? null);
    if (!target) continue;
    const key = b.kind === 'completeSet' ? (c: CandidateCredit) => c.dims.entity : (c: CandidateCredit) => baseCallsign(c.call) ?? c.call;
    const groups = b.per ? groupBy(all, (c) => dimOf(c, b.per!)) : new Map([['', all]]);
    for (const [perValue, group] of [...groups].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) {
      const at = completion(target, firstSeen(group, key));
      if (at !== null) bonuses.push({ kind: b.kind, label: b.per ? `${b.label} (${perValue})` : b.label, points: b.points, at });
    }
  }
  bonuses.sort((x, y) => x.at - y.at || (x.label < y.label ? -1 : x.label > y.label ? 1 : 0));
  for (const b of bonuses) {
    total += b.points;
    if (reachedAt === null || b.at > reachedAt) reachedAt = b.at;
  }

  const sorted: Record<string, number> = {};
  for (const k of Object.keys(breakdown).sort()) sorted[k] = breakdown[k]!;
  const score: Score = {
    entrantId: entrant.entrantId,
    board: boardId,
    total,
    breakdown: sorted,
    entities: new Set(all.map((c) => String(c.dims.entity))).size,
    bonuses,
    reachedAt,
    credits: all.length,
    versions: cc.versions,
  };
  if (completedAt !== undefined) score.completedAt = completedAt;
  return score;
}
