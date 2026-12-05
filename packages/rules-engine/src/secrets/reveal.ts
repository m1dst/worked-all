/** 023 (ADR-0024): when a scope's secret rules are revealed: its segment's upload close, else the contest's. */
import type { Contest } from '../schema/types.js';

export function revealAt(contest: Contest, scope: string): string {
  const seg = scope === '*' ? undefined : contest.period.segments?.find((s) => s.id === scope);
  return seg?.uploadsCloseAt ?? contest.period.uploadsCloseAt;
}

/** The UTC range a scope covers: its segment, or the whole contest for "*". */
export function scopeRange(contest: Contest, scope: string): { start: string; end: string } | null {
  if (scope === '*') return { start: contest.period.start, end: contest.period.end };
  const seg = contest.period.segments?.find((s) => s.id === scope);
  return seg ? { start: seg.start, end: seg.end } : null;
}
