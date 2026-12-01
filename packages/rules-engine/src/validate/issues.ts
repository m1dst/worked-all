/** Issue helpers: JSON Pointer paths, own-property checks, and "did you mean" suggestions. */
import type { Issue } from '../types.js';

export class Issues {
  readonly errors: Issue[] = [];
  readonly warnings: Issue[] = [];
  error(code: string, path: string, message: string, suggestion?: string): void {
    this.errors.push(suggestion === undefined ? { severity: 'error', code, path, message } : { severity: 'error', code, path, message, suggestion });
  }
  warn(code: string, path: string, message: string): void {
    this.warnings.push({ severity: 'warning', code, path, message });
  }
}

/** Escapes a key for use in a JSON Pointer (RFC 6901). */
export function ptr(base: string, key: string | number): string {
  const k = String(key).replaceAll('~', '~0').replaceAll('/', '~1');
  return base === '/' ? `/${k}` : `${base}/${k}`;
}

/** Own-property lookup that ignores Object.prototype ("constructor", "toString", "__proto__"…). */
export function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/** Nearest candidate: edit distance ≤ 2, otherwise a prefix relation (e.g. "equals" → "eq"). */
export function suggest(input: string, candidates: Iterable<string>): string | undefined {
  let best: string | undefined;
  let bestD = 3;
  const lower = input.toLowerCase();
  const list = [...candidates].sort();
  for (const c of list) {
    const d = distance(lower, c.toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  if (best) return best;
  return list.find((c) => lower.startsWith(c.toLowerCase()) || c.toLowerCase().startsWith(lower));
}

export const didYouMean = (s: string | undefined) => (s ? ` (did you mean "${s}"?)` : '');
