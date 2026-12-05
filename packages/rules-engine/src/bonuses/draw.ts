/**
 * 023 (ADR-0025): the seeded draw of secret bonus rules from the pool. Pure and deterministic: the
 * same contest, spec, seed and pool version give the same rules (constitution IV). For each period,
 * largest multiplier first, it takes the first shuffled candidate that can happen in the period but
 * not in every minute of it, isn't already used in the contest, and is of a kind not used in this
 * period (nor in the previous one, while any other kind would do).
 */
import { Prng } from '@sdarc/radio-kit/random';
import type { Contest, Predicate } from '../schema/types.js';
import { matchesSomeNotAll, minutesMatched } from '../secrets/minutes.js';
import { scopeRange } from '../secrets/reveal.js';
import type { SecretRule, SecretScope } from '../secrets/types.js';
import { BONUS_POOL, BONUS_POOL_VERSION, type BonusCandidate } from './pool.js';

export interface DrawSpecItem {
  times: number;
  count: number;
}

export interface DrawOptions {
  /** Templates (e.g. "fixedMinute:13:37") or whole kinds (e.g. "bandOrMode") never to draw. */
  exclude?: string[];
  /** The periods to draw for; default: every segment, else "*" for the whole contest. */
  scopes?: string[];
  /** Redraw only this period; the others come from `keep`. */
  only?: string;
  keep?: readonly { scope: string; rules: readonly SecretRule[] }[];
  /** false: leave each rule's coverage out (null), which saves a scan of every minute; default true. */
  coverage?: boolean;
}

export type DrawnRule = SecretRule & { template: string; coverage: number | null };

export interface DrawResult {
  poolVersion: number;
  seed: string;
  spec: DrawSpecItem[];
  scopes: { scope: string; rules: DrawnRule[] }[];
}

export class DrawError extends Error {
  readonly code = 'POOL_EXHAUSTED';
  constructor(
    readonly scope: string,
    readonly reason: string,
  ) {
    super(`POOL_EXHAUSTED: no rule in the pool can fill ${scope === '*' ? 'the whole contest' : `the period "${scope}"`}: ${reason}`);
  }
}

const range = (contest: Contest, scope: string): [number, number] => {
  const r = scopeRange(contest, scope);
  if (!r) throw new DrawError(scope, `"${scope}" isn't a period of this contest`);
  return [Date.parse(r.start) / 1000, Date.parse(r.end) / 1000];
};

/**
 * Minute scans are pure functions of the condition and the range, and the same pairs recur across
 * periods and seeds, so they are remembered (a bounded cache: results never depend on it).
 */
const CACHE_MAX = 20_000;
const coverageCache = new Map<string, number | null>();
const happensCache = new Map<string, boolean | null>();
function remembered<T>(cache: Map<string, T>, key: string, compute: () => T): T {
  if (cache.has(key)) return cache.get(key) as T;
  const v = compute();
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, v);
  return v;
}

/** The share of a scope's minutes `when` matches, or null when it depends on activity (a band or mode). */
export function coverage(contest: Contest, scope: string, when: Predicate): number | null {
  const [start, end] = range(contest, scope);
  return remembered(coverageCache, `${JSON.stringify(when)}|${start}|${end}`, () => {
    const m = minutesMatched(when, start, end);
    return m ? m.matched / m.total : null;
  });
}

export function drawBonuses(contest: Contest, spec: readonly DrawSpecItem[], seed: string, opts: DrawOptions = {}): DrawResult {
  const scopes = opts.scopes ?? (contest.period.segments?.length ? contest.period.segments.map((s) => s.id) : ['*']);
  const exclude = new Set(opts.exclude ?? []);
  const pool = BONUS_POOL.flatMap((t) => t.candidates).filter((c) => !exclude.has(c.template) && !exclude.has(c.kind));
  const order = [...spec].sort((a, b) => b.times - a.times);
  const prng = new Prng(`worked-all-bonus-draw|${contest.id}|${BONUS_POOL_VERSION}|${seed}`);
  const kept = new Map((opts.keep ?? []).map((s) => [s.scope, s.rules]));
  const key = (w: Predicate) => JSON.stringify(w);
  const used = new Set<string>();
  // Rules kept from an earlier draw are never drawn again.
  if (opts.only) for (const [scope, rules] of kept) if (scope !== opts.only) for (const r of rules) used.add(key(r.when));

  const out: DrawResult['scopes'] = [];
  let previous = new Set<string>();
  for (const scope of scopes) {
    if (opts.only && scope !== opts.only) {
      const rules = kept.get(scope);
      if (!rules) throw new DrawError(scope, 'there is no earlier draw to keep for it');
      out.push({
        scope,
        rules: rules.map((r) => ({
          ...r,
          template: r.template ?? 'hand-written',
          coverage: opts.coverage === false ? null : coverage(contest, scope, r.when),
        })),
      });
      previous = new Set(rules.map((r) => (r.template ?? '').split(':')[0]!));
      continue;
    }
    const [start, end] = range(contest, scope);
    const fits = new Map<string, boolean>();
    /** Whether a candidate can happen in this period, but not in every minute of it (computed once, lazily). */
    const happens = (c: BonusCandidate) => {
      let f = fits.get(c.template);
      if (f === undefined) {
        f = c.activityDependent || remembered(happensCache, `${c.template}|${start}|${end}`, () => matchesSomeNotAll(c.when, start, end)) !== false;
        fits.set(c.template, f);
      }
      return f;
    };
    const here = new Set<string>();
    const rules: DrawnRule[] = [];
    for (const item of order)
      for (let n = 0; n < item.count; n++) {
        const shuffled = prng.shuffle([...pool]);
        const ok = (c: BonusCandidate, avoidPrevious: boolean) =>
          !used.has(key(c.when)) && !here.has(c.kind) && !(avoidPrevious && previous.has(c.kind)) && happens(c);
        const pick = shuffled.find((c) => ok(c, true)) ?? shuffled.find((c) => ok(c, false));
        if (!pick) throw new DrawError(scope, `${item.count} ×${item.times} rules are asked for, and too few kinds of rule remain that can happen in it`);
        used.add(key(pick.when));
        here.add(pick.kind);
        const cov = opts.coverage === false ? null : coverage(contest, scope, pick.when);
        rules.push({ when: pick.when, times: item.times, label: pick.label, description: pick.description, template: pick.template, coverage: cov });
      }
    out.push({ scope, rules });
    previous = here;
  }
  return { poolVersion: BONUS_POOL_VERSION, seed, spec: order.map((s) => ({ ...s })), scopes: out };
}

/** A draw's scopes as a secrets file's, without coverage (the salts come from the caller's secure random source). */
export function drawnScopes(r: DrawResult, salts: Record<string, string>): SecretScope[] {
  return r.scopes.map((s) => ({
    scope: s.scope,
    salt: salts[s.scope]!,
    rules: s.rules.map(({ when, times, label, description, template }) => ({ when, times, label, description, template })),
  }));
}
