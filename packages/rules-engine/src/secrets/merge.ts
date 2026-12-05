/**
 * 023 (ADR-0024): a contest with its secret rules added. Each scope's rules are appended to its
 * segment's multipliers (the contest's points are copied into a segment that has none of its own),
 * and "*" to the contest's and every segment's own. Appended rules are tagged, so compiled points
 * carry a neutral label ("Secret bonus ×3") and a `secretRef`, never the rule's text.
 */
import type { Contest, Multiplier, Points } from '../schema/types.js';
import type { SecretScope } from './types.js';

export function withSecrets(contest: Contest, scopes: readonly SecretScope[]): Contest {
  if (!scopes.length) return contest;
  const stack = contest.secretBonuses?.stack;
  const tagged = (s: SecretScope): Multiplier[] =>
    s.rules.map((r, index) => ({ when: r.when, times: r.times, label: r.label, secret: { scope: s.scope, index } }));
  const add = (p: Points, extra: Multiplier[]): Points => ({
    ...p,
    ...(stack !== undefined ? { stack } : {}),
    multipliers: [...(p.multipliers ?? []), ...extra],
  });

  const all = scopes.filter((s) => s.scope === '*').flatMap(tagged);
  const points = all.length ? add(contest.points, all) : contest.points;
  const segments = contest.period.segments?.map((seg) => {
    const own = scopes.filter((s) => s.scope === seg.id).flatMap(tagged);
    const base = seg.rules?.points;
    if (base) return all.length || own.length ? { ...seg, rules: { ...seg.rules, points: add(base, [...all, ...own]) } } : seg;
    return own.length ? { ...seg, rules: { ...seg.rules, points: add(points, own) } } : seg;
  });
  return { ...contest, points, period: { ...contest.period, ...(segments ? { segments } : {}) } };
}
