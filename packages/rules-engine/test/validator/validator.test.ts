/** 002 T027–T029: the validator gives the expected issues at the expected locations. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateContest } from '../../src/index.js';
import { FIXTURES } from '../helpers/fixtures.js';

type Op = { op: 'set' | 'remove'; path: string; value?: unknown };
type Case = { name: string; ops: Op[]; issues: [string, string, string][]; lists?: string[]; suggestion?: string; message?: string };

const base = JSON.parse(readFileSync(new URL('wae-core/contest.json', FIXTURES), 'utf8')) as Record<string, unknown>;
const { cases } = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8')) as { cases: Case[] };

function apply(doc: unknown, ops: Op[]): unknown {
  const out = structuredClone(doc) as Record<string, unknown>;
  for (const { op, path, value } of ops) {
    const parts = path.split('/').slice(1);
    const last = parts.pop()!;
    let node = out as Record<string, unknown>;
    for (const p of parts) node = (node[p] ??= {}) as Record<string, unknown>;
    if (op === 'remove') delete node[last];
    else node[last] = value;
  }
  return out;
}

const summary = (r: ReturnType<typeof validateContest>) => [...(r.ok ? [] : r.errors), ...r.warnings].map((i) => [i.severity, i.code, i.path]);

describe('validateContest: structure and meaning (T027, T028)', () => {
  it('accepts the base document with no issues', () => {
    const r = validateContest(base);
    expect(summary(r)).toEqual([]);
    expect(r.ok).toBe(true);
  });

  for (const c of cases) {
    it(c.name, () => {
      const r = validateContest(apply(base, c.ops), c.lists ? { lists: c.lists } : {});
      expect(summary(r).sort()).toEqual([...c.issues].sort());
      expect(r.ok).toBe(!c.issues.some(([sev]) => sev === 'error'));
      const all = [...(r.ok ? [] : r.errors), ...r.warnings];
      if (c.suggestion) expect(all[0]?.suggestion).toBe(c.suggestion);
      if (c.message) expect(all[0]?.message).toBe(c.message);
      for (const i of all) expect(i.message, `${i.code} has a message`).toMatch(/\S/);
    });
  }
});

describe('validateContest: limits (T027)', () => {
  const board = (i: number) => ({ id: `b${i}`, title: `Board ${i}`, entrants: { callsign: { eq: `G${i}ABC` } } });
  it('more than 20 leaderboards', () => {
    expect(summary(validateContest({ ...base, leaderboards: Array.from({ length: 21 }, (_, i) => board(i)) }))).toContainEqual([
      'error',
      'TOO_MANY',
      '/leaderboards',
    ]);
  });
  it('more than 50 awards', () => {
    const awards = Array.from({ length: 51 }, (_, i) => ({ id: `a${i}`, title: `Award ${i}`, leaderboard: 'overall', places: 1 }));
    expect(summary(validateContest({ ...base, awards }))).toContainEqual(['error', 'TOO_MANY', '/awards']);
  });
  it('predicate nesting deeper than 8', () => {
    let p: unknown = { band: { eq: '20m' } };
    for (let i = 0; i < 9; i++) p = { not: p };
    const r = summary(validateContest({ ...base, contacts: { ...(base.contacts as object), where: p } }));
    expect(r.some(([sev, code]) => sev === 'error' && code === 'PREDICATE_TOO_DEEP')).toBe(true);
  });
  it('more than 50 distinct list references', () => {
    const where = { any: Array.from({ length: 51 }, (_, i) => ({ baseCall: { inList: `list${i}` } })) };
    expect(summary(validateContest({ ...base, contacts: { ...(base.contacts as object), where } }))).toContainEqual(['error', 'TOO_MANY_LIST_REFS', '/']);
  });
  it('documents over 256 KB', () => {
    const big = { ...base, text: { notes: [String('x').repeat(270_000)] } };
    expect(summary(validateContest(big))).toContainEqual(['error', 'DOCUMENT_TOO_LARGE', '/']);
  });
  it('non-object input', () => {
    for (const bad of [null, 42, 'contest', []]) expect(validateContest(bad).ok).toBe(false);
  });
});

describe('validateContest: determinism and safety (T029, spec US2 AS4)', () => {
  it('gives identical results twice', () => {
    const doc = apply(base, [{ op: 'set', path: '/contacts/where', value: { contnent: { eq: 'EU' } } }]);
    expect(validateContest(doc)).toEqual(validateContest(doc));
  });
  it('treats prototype names and code-like strings as plain data', () => {
    const where: unknown = {
      all: [{ constructor: { eq: 'x' } }, { call: { toString: 1 } }, { call: { matches: 'toString' } }, { call: { matches: 'hasOwnProperty' } }],
    };
    const doc = JSON.parse(JSON.stringify({ ...base, title: 'eval(alert(1))', contacts: { ...(base.contacts as object), where } }));
    const r = validateContest(doc);
    expect(summary(r).sort()).toEqual(
      [
        ['error', 'UNKNOWN_FIELD', '/contacts/where/all/0/constructor'],
        ['error', 'UNKNOWN_OPERATOR', '/contacts/where/all/1/call/toString'],
        ['error', 'BAD_OPERAND', '/contacts/where/all/2/call/matches'],
        ['error', 'BAD_OPERAND', '/contacts/where/all/3/call/matches'],
      ].sort(),
    );
    const proto = JSON.parse(`{"__proto__": {"polluted": true}, ${JSON.stringify(base).slice(1)}`);
    expect(summary(validateContest(proto))).toEqual([['error', 'UNKNOWN_PROPERTY', '/__proto__']]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
