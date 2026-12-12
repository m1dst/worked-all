/**
 * 026 (US6; FR-017, FR-018; research R13): the design a contest's certificates are drawn in, worked
 * out from its frozen rules alone (constitution III: no contest is named in code). The first match
 * wins: letter values → tiles; a bingo card → bingo; parks, summits or WWFF references → outdoors;
 * distance points → distance; anything else → classic.
 */
import type { Contest } from '@worked-all/rules-engine';

export type ThemeName = 'tiles' | 'bingo' | 'outdoors' | 'distance' | 'classic';

export interface CertificateTheme {
  name: ThemeName;
  /** The tiles theme: the letter table the contest scores by (the same as the leaderboards' tiles). */
  tiles?: { values: Record<string, number>; digits: 'face' | 'table' };
  /** The classic theme: the continents the contest's countries must be in, for its map (empty = the world). */
  continents?: string[];
}

type Points = Contest['points'];
type Value = Points['value'];

const REFERENCE_FIELDS = /"(potaRef|sotaRef|wwffRef)"/;

function pointRules(contest: Contest): Points[] {
  return [contest.points, ...(contest.period.segments ?? []).flatMap((s) => (s.rules?.points ? [s.rules.points] : []))].filter(Boolean);
}

const fnOf = (v: Value): string | null => (typeof v === 'number' ? null : v.fn);

export function certificateTheme(contest: Contest): CertificateTheme {
  const points = pointRules(contest);
  for (const p of points) {
    const v = p.value;
    if (typeof v !== 'number' && v.fn === 'letterValues') return { name: 'tiles', tiles: { values: v.values, digits: v.digits ?? 'face' } };
  }
  if (contest.bingo) return { name: 'bingo' };
  // The rules' own fields, never the organiser's prose.
  const prose = new Set(['text', 'title', 'tagline']);
  const rules = JSON.stringify(contest, (key, value: unknown) => (prose.has(key) ? undefined : value));
  if (REFERENCE_FIELDS.test(rules)) return { name: 'outdoors' };
  if (points.some((p) => fnOf(p.value) === 'distanceKm')) return { name: 'distance' };
  return { name: 'classic', continents: continentsOf(contest) };
}

/** The continents the rules' valid sets name (`countryFile.continent`), sorted, without repeats. */
function continentsOf(contest: Contest): string[] {
  const found = new Set<string>();
  JSON.stringify(contest, (key, value: unknown) => {
    if (key === 'countryFile' && value && typeof value === 'object') {
      const c = (value as { continent?: string | string[] }).continent;
      for (const x of c === undefined ? [] : Array.isArray(c) ? c : [c]) found.add(x);
    }
    return value;
  });
  return [...found].sort();
}
