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
import { CARD_FREE, linePositions } from '../bingo/card.js';
import type { BoardRules, CompiledContest } from '../compile/compile.js';
import type { BonusAward, CandidateCredit, EntrantContext, Epoch, Score } from '../types.js';
import { compareCredits, isBonusKey } from './merge.js';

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

interface Reduced {
  total: number;
  reachedAt: Epoch | null;
  breakdown: Record<string, number>;
  bonuses: BonusAward[];
  completedAt?: Epoch;
}

export function reduceBoard(cc: CompiledContest, boardId: string, winners: Iterable<CandidateCredit>, entrant: EntrantContext): Score {
  const board = cc.boards.find((b) => b.id === boardId);
  if (!board) throw new Error(`Unknown leaderboard "${boardId}"`);
  const onBoard = [...winners].filter((c) => c.board === boardId).sort(compareCredits);
  // 016 (ADR-0022): bonus credits are set aside; only `eachValue` awards read them.
  const all = cc.hasEachValue ? onBoard.filter((c) => !isBonusKey(c.key)) : onBoard;
  const bonusCredits = cc.hasEachValue ? onBoard.filter((c) => isBonusKey(c.key)) : [];
  const agg = board.aggregate;
  let r: Reduced;
  if (agg.kind === 'segments' && board.bySegment) r = reduceSegments(cc, board.bySegment, agg.combine ?? 'sum', all);
  else if (agg.kind === 'bingo') r = reduceBingo(cc, all, entrant);
  else r = reduceWith(cc, board.base, board.breakdown, all, bonusCredits);

  const sorted: Record<string, number> = {};
  for (const k of Object.keys(r.breakdown).sort()) sorted[k] = r.breakdown[k]!;
  const score: Score = {
    entrantId: entrant.entrantId,
    board: boardId,
    total: r.total,
    breakdown: sorted,
    entities: new Set(all.map((c) => String(c.dims.entity))).size,
    bonuses: r.bonuses,
    reachedAt: r.reachedAt,
    credits: all.length,
    versions: cc.versions,
  };
  if (r.completedAt !== undefined) score.completedAt = r.completedAt;
  return score;
}

/**
 * A `segments` board (011, ADR-0017): each segment's credits reduced with that segment's rules, then
 * combined: the sum of segment totals, or the number of segments with a total above zero.
 * Order-independent because each segment's reduction is, and a sum or a count is.
 */
function reduceSegments(cc: CompiledContest, bySegment: Record<string, BoardRules>, combine: 'sum' | 'entered', all: CandidateCredit[]): Reduced {
  const groups = groupBy(all, (c) => c.dims.segment);
  const breakdown: Record<string, number> = {};
  const bonuses: BonusAward[] = [];
  let total = 0;
  let reachedAt: Epoch | null = null;
  for (const seg of cc.segments) {
    const credits = groups.get(seg.id);
    const rules = bySegment[seg.id];
    if (!credits || !rules) continue;
    const r = reduceWith(cc, rules, [], credits);
    breakdown[seg.id] = r.total;
    for (const b of r.bonuses) bonuses.push({ ...b, label: `${b.label} (${seg.title})` });
    if (r.total <= 0) continue;
    total += combine === 'sum' ? r.total : 1;
    if (r.reachedAt !== null && (reachedAt === null || r.reachedAt > reachedAt)) reachedAt = r.reachedAt;
  }
  return { total, reachedAt, breakdown, bonuses };
}

/**
 * Callsign Bingo (011, ADR-0018): squares marked by a winning credit (plus the free square), the
 * completed lines, and a full house. Order-independent: the marked set is the set of winning keys.
 */
function reduceBingo(cc: CompiledContest, all: CandidateCredit[], entrant: EntrantContext): Reduced {
  const b = cc.bingo!;
  const card = entrant.card ?? [];
  const markedAt = firstSeen(all, (c) => c.dims.entity);
  const marked = new Set(card.filter((t) => t !== CARD_FREE && markedAt.has(t)));
  const timeOf = (i: number): Epoch | null => (card[i] === CARD_FREE ? null : (markedAt.get(card[i]!) ?? null));
  // The free square counts only alongside a real mark: an entrant with no credits scores nothing.
  const isMarked = (t: string) => marked.has(t) || (t === CARD_FREE && marked.size > 0);
  const squares = card.filter(isMarked).length;
  const lines = linePositions(b.size, b.diagonals).filter((l) => l.cells.every((i) => isMarked(card[i]!)));
  const full = card.length === b.size * b.size && squares === card.length;
  const total = squares * b.points.square + lines.length * b.points.line + (full ? b.points.fullHouse : 0);
  const contributing = b.points.square > 0 ? card.map((_, i) => i) : lines.flatMap((l) => l.cells);
  const reachedAt = total > 0 ? maxOf(contributing.map(timeOf).filter((t): t is Epoch => t !== null)) : null;
  const r: Reduced = { total, reachedAt, breakdown: { squares, lines: lines.length, fullHouse: full ? 1 : 0 }, bonuses: [] };
  if (full) {
    const at = maxOf(card.map((_, i) => timeOf(i)).filter((t): t is Epoch => t !== null));
    if (at !== null) r.completedAt = at;
  }
  return r;
}

/** One rule set's reduction: totals, breakdown and per-entrant bonuses (the engine before 011). */
function reduceWith(cc: CompiledContest, br: BoardRules, breakdownDims: string[], all: CandidateCredit[], bonusCredits: CandidateCredit[] = []): Reduced {
  const agg = br.aggregate;
  if (agg.kind === 'segments' || agg.kind === 'bingo') throw new Error(`The ${agg.kind} aggregate can't be used here.`);

  // Which credits count towards the total.
  let selected = all;
  if (agg.kind === 'best') {
    const byPoints = (a: CandidateCredit, b: CandidateCredit) => b.points - a.points || compareCredits(a, b);
    selected = [...groupBy(all, (c) => c.bucket).values()].flatMap((g) => [...g].sort(byPoints).slice(0, agg.take)).sort(compareCredits);
  }

  // ADR-0006: credits in a group that reaches `minCredits` have their points multiplied.
  const gm = agg.kind !== 'count' ? agg.groupMultiplier : undefined;
  const boosted = new Set<CandidateCredit>();
  if (gm)
    for (const g of groupBy(selected, (c) => gm.per.map((d) => String(dimOf(c, d))).join('|')).values())
      if (g.length >= gm.minCredits) g.forEach((c) => boosted.add(c));
  const pts = (c: CandidateCredit) => (boosted.has(c) ? c.points * gm!.times : c.points);

  let total: number;
  let reachedAt: Epoch | null;
  const breakdown: Record<string, number> = {};
  const breakdownKey = (c: CandidateCredit) => breakdownDims.map((d) => String(dimOf(c, d) ?? '—')).join(' · ');
  if (agg.kind === 'count') {
    const seen = firstSeen(all, (c) => dimOf(c, agg.of));
    total = seen.size;
    reachedAt = maxOf(seen.values());
    if (breakdownDims.length) for (const [k, g] of groupBy(all, breakdownKey)) breakdown[k] = firstSeen(g, (c) => dimOf(c, agg.of)).size;
  } else {
    total = selected.reduce((sum, c) => sum + pts(c), 0);
    reachedAt = maxOf(selected.filter((c) => c.points > 0).map((c) => c.qsoAt));
    if (breakdownDims.length) for (const c of selected) breakdown[breakdownKey(c)] = (breakdown[breakdownKey(c)] ?? 0) + pts(c);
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
  const members = br.rules.validSet?.members ?? null;
  if (members) {
    const at = completion(
      members,
      firstSeen(all, (c) => c.dims.entity),
    );
    if (at !== null) completedAt = at;
  }
  for (const b of br.rules.bonuses) {
    if (b.kind === 'firstToComplete' || b.kind === 'eachValue') continue;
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
  // 016 (ADR-0022): each different value of `of` among the bonus credits, `points` each.
  for (const e of br.rules.eachValue) {
    const b = br.rules.bonuses[e.index]!;
    const prefix = `#${e.index}|`;
    const seen = firstSeen(
      bonusCredits.filter((c) => c.key.startsWith(prefix)),
      (c) => c.key,
    );
    const at = maxOf(seen.values());
    if (at !== null && b.kind === 'eachValue') bonuses.push({ kind: 'eachValue', label: `${b.label}: ${seen.size}`, points: seen.size * b.points, at });
  }
  bonuses.sort((x, y) => x.at - y.at || (x.label < y.label ? -1 : x.label > y.label ? 1 : 0));
  for (const b of bonuses) {
    total += b.points;
    if (reachedAt === null || b.at > reachedAt) reachedAt = b.at;
  }
  const r: Reduced = { total, reachedAt, breakdown, bonuses };
  if (completedAt !== undefined) r.completedAt = completedAt;
  return r;
}
