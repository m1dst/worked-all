/** What a rules document asks of reference data (pure; research R11). */
import type { Contest } from '@worked-all/rules-engine';

/** Names of every list a rules document uses (`inList` predicates, `validSet.list`, `workedList` bonuses), sorted. */
export function listsUsed(contest: Contest): string[] {
  const found = new Set<string>();
  const walk = (v: unknown, key: string | null) => {
    if (typeof v === 'string') {
      if (key === 'inList' || key === 'notInList' || key === 'list') found.add(v);
    } else if (Array.isArray(v)) {
      for (const x of v) walk(x, null);
    } else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, k);
    }
  };
  walk(contest, null);
  return [...found].sort();
}

/** The instant after which no uploads are accepted: the latest of the period's and segments' closes. */
export function uploadsCloseAt(contest: Contest): number {
  const times = [contest.period.uploadsCloseAt, ...(contest.period.segments ?? []).map((s) => s.uploadsCloseAt).filter((t): t is string => !!t)];
  return Math.max(...times.map((t) => Date.parse(t) / 1000));
}
