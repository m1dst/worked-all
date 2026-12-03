/** 010 T004: the ranking and reduce helpers stay free of database and cache code (the playground imports them). */
import { describe, expect, it } from 'vitest';
import rank from '../src/public/rank.ts?raw';
import reduce from '../src/scoring/reduce-all.ts?raw';

const imports = (src: string) => [...src.matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]!);

describe('pure modules', () => {
  it.each([
    ['public/rank.ts', rank],
    ['scoring/reduce-all.ts', reduce],
  ])('%s imports only the engine and kit helpers', (_name, src) => {
    for (const i of imports(src)) expect(i, i).toMatch(/^@worked-all\/|^@sdarc\/radio-kit\/ham$/);
  });
});
