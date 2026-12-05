/**
 * Tie-break keys (contract: rules-document.md "Tie-breaks"; FR-051). Each compares two entrants'
 * results; negative means `a` ranks higher. A missing value (e.g. no reachedAt for a zero score)
 * compares equal to another missing value and after any present one.
 */
import type { Epoch, Score } from '../types.js';

export interface RankInput {
  score: Score;
  firstUploadAt: Epoch | null;
}

export type TieBreakKey = 'score:desc' | 'entities:desc' | 'reachedAt:asc' | 'firstUploadAt:asc';

const nullsLast = (a: number | null, b: number | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b);

export const TIE_BREAKS: Record<TieBreakKey, (a: RankInput, b: RankInput) => number> = {
  'score:desc': (a, b) => b.score.total - a.score.total,
  'entities:desc': (a, b) => b.score.entities - a.score.entities,
  'reachedAt:asc': (a, b) => nullsLast(a.score.reachedAt, b.score.reachedAt),
  'firstUploadAt:asc': (a, b) => nullsLast(a.firstUploadAt, b.firstUploadAt),
};

/** 022: what each tie-break compares, for the rules reference and the vocabulary. */
export const TIE_BREAK_DOCS: Record<TieBreakKey, string> = {
  'score:desc': 'the higher score ranks first',
  'entities:desc': 'more different entities ranks first',
  'reachedAt:asc': 'whoever reached their score first ranks first',
  'firstUploadAt:asc': 'whoever uploaded their first log first ranks first',
};

export const DEFAULT_TIE_BREAK: readonly TieBreakKey[] = ['score:desc', 'reachedAt:asc'];
