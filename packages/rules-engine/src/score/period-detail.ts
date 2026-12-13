/**
 * 034 (research R2–R5): what a period's table shows beside each score — the counted contacts, how
 * many earned each bonus size, and the best contact — from the entrant's winning credits for the
 * period's board. Pure; the score writer stores the result beside the score.
 */
import type { Contest } from '../schema/types.js';
import type { CandidateCredit } from '../types.js';
import { periodBonuses } from '../rules-text/period-bonuses.js';
import { compareCredits, isBonusKey } from './merge.js';

/** The best contact: only what the table shows (FR-004) — never a time, band or mode. */
export interface BestContact {
  call: string;
  points: number;
  /** The bonus size; 1 when no bonus applied. */
  times: number;
  /** The bonus label as the credit carries it; absent when `times` is 1. */
  label?: string;
}

export interface PeriodDetail {
  /** Counted contacts in the period (bonus credits left out). */
  contacts: number;
  /** Per bonus size ≥ 2 the period can give, or that occurs: how many counted contacts earned it. */
  bonuses: Record<string, number>;
  best?: BestContact;
}

export interface PeriodDetailOptions {
  /** The multipliers that can name a credit's label (public, and any revealed secret ones). */
  multipliers: readonly { times: number; label: string }[];
  /** As `points.stack`: several bonuses multiply together, their labels joined by " + ". */
  stack: boolean;
  /** The sizes the period can give, so every row carries the same columns. */
  sizes: readonly number[];
}

const SECRET = /^secret bonus ×(\d+)$/i;
const norm = (s: string) => s.trim().toLowerCase();

/**
 * A credit's bonus size from its label (R2): a public label's `times`, the product of a stacked
 * label's parts, the N of a neutral "Secret bonus ×N", and 1 for no label or one the rules no
 * longer have (the writer re-scores after an amendment anyway).
 */
export function bonusFactor(label: string | undefined, multipliers: PeriodDetailOptions['multipliers'], stack: boolean): number {
  if (!label) return 1;
  const one = (part: string): number => {
    const secret = SECRET.exec(part.trim());
    if (secret) return Number(secret[1]);
    return multipliers.find((m) => norm(m.label) === norm(part))?.times ?? 1;
  };
  if (!stack || !label.includes(' + ')) return one(label);
  return label.split(' + ').reduce((p, part) => p * one(part), 1);
}

export function periodDetail(credits: Iterable<CandidateCredit>, opts: PeriodDetailOptions): PeriodDetail {
  const bonuses: Record<string, number> = {};
  for (const s of [...opts.sizes].filter((s) => s >= 2).sort((a, b) => a - b)) bonuses[String(s)] = 0;
  let contacts = 0;
  let best: CandidateCredit | undefined;
  let bestTimes = 1;
  for (const c of credits) {
    if (isBonusKey(c.key)) continue;
    contacts++;
    const times = bonusFactor(c.multiplierLabel, opts.multipliers, opts.stack);
    if (times >= 2) bonuses[String(times)] = (bonuses[String(times)] ?? 0) + 1;
    if (!best || c.points > best.points || (c.points === best.points && compareCredits(c, best) < 0)) {
      best = c;
      bestTimes = times;
    }
  }
  // Keys in size order, a stacked size that occurred included.
  const ordered = Object.fromEntries(Object.entries(bonuses).sort((a, b) => Number(a[0]) - Number(b[0])));
  return {
    contacts,
    bonuses: ordered,
    ...(best
      ? {
          best: {
            call: best.call,
            points: best.points,
            times: bestTimes,
            ...(bestTimes > 1 && best.multiplierLabel ? { label: best.multiplierLabel } : {}),
          },
        }
      : {}),
  };
}

/**
 * Whether a board's table carries detail (FR-001, FR-010): a board of one period that scores
 * points per contact (its aggregate is `sum` or `best`), with the multipliers and stacking in force
 * there (the period's own points when it has them). Null for whole-contest boards, counts of
 * entities, segment totals and Bingo. Works on the rules document, so the views need no compile.
 */
export function detailFor(
  contest: Contest,
  boardId: string,
): { segmentId: string; multipliers: readonly { times: number; label: string }[]; stack: boolean } | null {
  const board = contest.leaderboards.find((b) => b.id === boardId);
  if (!board?.segment) return null;
  const seg = contest.period.segments?.find((s) => s.id === board.segment);
  if (!seg) return null;
  const aggregate = board.aggregate ?? seg.rules?.aggregate ?? contest.aggregate;
  if (aggregate?.kind !== 'sum' && aggregate?.kind !== 'best') return null;
  const points = seg.rules?.points ?? contest.points;
  if (!points) return null;
  return { segmentId: seg.id, multipliers: points.multipliers ?? [], stack: points.stack === true };
}

/**
 * A board's detail from the entrant's winning credits (all boards' credits may be given; only this
 * board's count), or null when the board's table carries none. The one path the score writer and
 * the backfill share, so they can't disagree.
 */
export function boardDetail(contest: Contest, boardId: string, credits: Iterable<CandidateCredit>): PeriodDetail | null {
  const d = detailFor(contest, boardId);
  if (!d) return null;
  const own = [...credits].filter((c) => c.board === boardId);
  return periodDetail(own, { ...d, sizes: sizesOf(contest, d.segmentId) });
}

/** The bonus sizes a segment can give, worked out once per rules document (a rebuild asks per entrant). */
const SIZES = new WeakMap<Contest, Map<string, number[]>>();
function sizesOf(contest: Contest, segmentId: string): number[] {
  let bySeg = SIZES.get(contest);
  if (!bySeg) SIZES.set(contest, (bySeg = new Map()));
  let sizes = bySeg.get(segmentId);
  if (!sizes) bySeg.set(segmentId, (sizes = periodBonuses(contest, segmentId).map((b) => b.times)));
  return sizes;
}
