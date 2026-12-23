/**
 * 039 T019 (FR-001; contracts/runner.md "Where it is called"): every write that can queue re-scoring
 * wakes the runner, so a new cause cannot skip the wake unnoticed.
 *
 * - The queuers are the modules that call `createJobsStmts`, `createJob` or `rescoreStmt`, or insert
 *   into `rescore_requests` or `scoring_jobs` themselves.
 * - Every write route of a route module that reaches a queuer must be covered by `wakesAfter`.
 * - Apart from route modules, the cron (`refdata/jobs.ts`, `refdata/registry.ts`) and `scoring/`
 *   itself, nothing the worker's entry reaches may reach a queuer.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { wakesAfter } from '../../apps/worker/src/scoring/wake.js';

const SRC = resolve(__dirname, '../../apps/worker/src');
const rel = (f: string) => relative(SRC, f).replace(/\\/g, '/');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith('.ts') && !d.name.endsWith('.d.ts') ? [join(dir, d.name)] : [],
  );
}

const ALL = files(SRC);
const SOURCES = new Map(ALL.map((f) => [rel(f), ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true)]));

/** Value imports (static, re-exports and dynamic), resolved to files under src. Type-only imports are left out. */
function importsOf(name: string): string[] {
  const sf = SOURCES.get(name)!;
  const out = new Set<string>();
  const add = (spec: string) => {
    if (!spec.startsWith('.')) return;
    const target = rel(resolve(dirname(join(SRC, name)), spec).replace(/\.js$/, '.ts'));
    if (SOURCES.has(target)) out.add(target);
  };
  const visit = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) && !n.importClause?.isTypeOnly && ts.isStringLiteral(n.moduleSpecifier)) add(n.moduleSpecifier.text);
    else if (ts.isExportDeclaration(n) && !n.isTypeOnly && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) add(n.moduleSpecifier.text);
    else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteral(n.arguments[0]))
      add(n.arguments[0].text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return [...out];
}

const GRAPH = new Map([...SOURCES.keys()].map((f) => [f, importsOf(f)]));

const QUEUE_CALLS = new Set(['createJobsStmts', 'createJob', 'rescoreStmt']);
const QUEUE_SQL = /INSERT\s+(?:OR\s+\w+\s+)?INTO\s+(?:rescore_requests|scoring_jobs)\b/i;

/** Where the three are defined: their own SQL is the definition, so only their callers count. */
const DEFINERS = new Set(['scoring/jobs.ts', 'refdata/d1-store.ts']);

/** Whether a module queues re-scoring: it calls one of the three, or inserts into the queue tables. */
function queues(name: string): boolean {
  const sf = SOURCES.get(name)!;
  if (!DEFINERS.has(name) && QUEUE_SQL.test(sf.text)) return true;
  let found = false;
  const visit = (n: ts.Node) => {
    if (found) return;
    if (ts.isCallExpression(n)) {
      const e = n.expression;
      const called = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : '';
      // A definer calling its own function (createJob wraps createJobsStmts) is still the definition.
      if (QUEUE_CALLS.has(called) && !DEFINERS.has(name)) found = true;
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

const QUEUERS = new Set([...SOURCES.keys()].filter(queues));

function reaches(from: string, targets: Set<string>, skip: (f: string) => boolean = () => false): string[] | null {
  const seen = new Set<string>([from]);
  const queue: string[][] = [[from]];
  while (queue.length) {
    const path = queue.shift()!;
    const at = path.at(-1)!;
    if (targets.has(at)) return path;
    for (const next of GRAPH.get(at) ?? [])
      if (!seen.has(next) && !skip(next)) {
        seen.add(next);
        queue.push([...path, next]);
      }
  }
  return null;
}

const isRouteModule = (f: string) => f.startsWith('http/routes/');

/** `METHOD /path` for each write route a module registers (`router.post('/…', …)` and the like). */
function writeRoutes(name: string): { method: string; path: string }[] {
  const out: { method: string; path: string }[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {
      const m = n.expression.name.text;
      if (['post', 'put', 'patch', 'delete'].includes(m)) out.push({ method: m.toUpperCase(), path: n.arguments[0].text });
    }
    ts.forEachChild(n, visit);
  };
  visit(SOURCES.get(name)!);
  return out;
}

/** A route pattern with sample values for its parameters. */
const sample = (pattern: string) => pattern.replace(/:\w+/g, 'x1');

describe('039 T019: the wake covers every route that can queue re-scoring', () => {
  it('finds the queuers and the route modules that reach them', () => {
    expect(QUEUERS.size).toBeGreaterThanOrEqual(5);
    expect(QUEUERS).toContain('scoring/finish.ts');
    expect(QUEUERS).toContain('scoring/rescore-scan.ts');
    const routes = [...SOURCES.keys()].filter(isRouteModule);
    expect(routes.length).toBeGreaterThan(10);
    expect(routes.filter((r) => reaches(r, QUEUERS))).toEqual(expect.arrayContaining(['http/routes/organiser.ts', 'http/routes/imports.ts']));
  });

  it('every write route of a module that reaches a queuer wakes the runner', () => {
    const missing: string[] = [];
    for (const r of [...SOURCES.keys()].filter(isRouteModule)) {
      const via = reaches(r, QUEUERS);
      if (!via) continue;
      for (const w of writeRoutes(r)) if (!wakesAfter(w.method, sample(w.path), 200)) missing.push(`${w.method} ${w.path} (${via.join(' -> ')})`);
    }
    expect(missing).toEqual([]);
  });

  it('nothing else the worker runs reaches a queuer: only routes, the cron and scoring itself', () => {
    const allowed = (f: string) => isRouteModule(f) || f === 'refdata/jobs.ts' || f === 'refdata/registry.ts' || f.startsWith('scoring/');
    const path = reaches('index.ts', QUEUERS, allowed);
    expect(path, path ? `reached a queuer outside a route or the cron: ${path.join(' -> ')}` : '').toBeNull();
  });
});
