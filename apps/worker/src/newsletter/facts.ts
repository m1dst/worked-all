/**
 * 031 (data-model.md "Facts"): the figures gathered for one issue. Only callsigns, counts and labels
 * the public site already shows (FR-007). Paths are site-relative; the renderer joins them to the
 * site's origin.
 */
export interface Delta {
  now: number;
  before: number;
}

export interface IssueFacts {
  week: string;
  /** ISO dates of the week's Monday and Sunday. */
  from: string;
  to: string;
  gatheredAt: number;
  /** No uploads this week. */
  quiet: boolean;
  numbers?: { contacts: Delta; uploaders: Delta; uploads: Delta };
  wrapped?: { year: number; path: string };
  moves?: { scheme: string; title: string; path: string; leader?: string; climbers: { callsign: string; from: number; to: number }[]; more: number }[];
  newOnBoard?: { items: { callsign: string; label: string; scheme: string }[]; more: number; path: string };
  catch?: { callsign: string; label: string; scheme: string; holders: number };
  welcome?: { callsigns: string[]; more: number };
  complete?: { items: { callsign: string; what: string; scheme: string }[]; more: number };
  nearly?: { items: { callsign: string; target: string; needed: number; missing: string[]; percent: number; scheme: string }[]; more: number };
  comingUp?: { at: string; text: string; path: string }[];
  results?: { scheme: string; title: string; path: string; winners: { title: string; callsign: string }[]; fun: { title: string; callsigns: string[] }[] }[];
  leaderboards: { title: string; path: string }[];
}

/** The most members a section lists before "and N more" (FR-006). */
export const LIST_MAX = 5;

export const emptyFacts = (week: string, from: string, to: string, now: number): IssueFacts => ({
  week,
  from,
  to,
  gatheredAt: now,
  quiet: false,
  leaderboards: [],
});
