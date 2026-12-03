/**
 * 014 T011 (AC8, FR-010): the view list is complete. Every route App.tsx serves has a view in
 * tests/acceptance/views.ts, so a new page can't skip the accessibility sweep.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VIEWS } from './views.js';

const app = readFileSync('apps/web/src/App.tsx', 'utf8');

/** The routes App.tsx serves: TITLES keys, matchPath patterns, the contest tabs, explicit cases. */
export function routesOf(source: string): string[] {
  const titles = /const TITLES[^=]*=\s*\{([\s\S]*?)\n\};/.exec(source)?.[1] ?? '';
  const out = new Set<string>([...titles.matchAll(/^\s*'([^']+)':/gm)].map((m) => m[1]!));
  for (const m of source.matchAll(/matchPath\('([^'$`]+)'/g)) out.add(m[1]!);
  const tabs = /\(\[([^\]]+)\] as const\)\.map\(\(t\) => \(\{ t, m: matchPath\(`\/contests\/:id\/\$\{t\}`/.exec(source)?.[1];
  for (const t of tabs?.match(/'([a-z-]+)'/g) ?? []) out.add(`/contests/:id/${t.replace(/'/g, '')}`);
  for (const m of source.matchAll(/case '(\/[^']*)':/g)) out.add(m[1]!);
  return [...out].sort();
}

describe('the view list', () => {
  it('finds the routes App.tsx serves (self-check)', () => {
    const routes = routesOf(app);
    expect(routes).toContain('/');
    expect(routes).toContain('/contests/:id/leaderboards/:board');
    expect(routes).toContain('/contests/:id/rules');
    expect(routes).toContain('/verify');
    expect(routes.length).toBeGreaterThanOrEqual(25);
  });

  it('covers every route App.tsx serves, and a not-found page', () => {
    const covered = new Set(VIEWS.map((v) => v.route.replace(/#.*$/, '')));
    expect(routesOf(app).filter((r) => !covered.has(r))).toEqual([]);
    expect(VIEWS.some((v) => v.route === '*')).toBe(true);
  });

  it('a route added to App.tsx and missing from the list is named (self-check)', () => {
    const more = app.replace("'/help': 'Help',", "'/help': 'Help',\n  '/news': 'News',");
    const covered = new Set(VIEWS.map((v) => v.route.replace(/#.*$/, '')));
    expect(routesOf(more).filter((r) => !covered.has(r))).toEqual(['/news']);
  });

  it('names each view once', () => {
    expect(new Set(VIEWS.map((v) => v.name)).size).toBe(VIEWS.length);
  });
});
