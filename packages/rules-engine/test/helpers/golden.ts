/**
 * Golden-file comparison (002 T009). Set UPDATE_GOLDEN=1 to rewrite expectations, only for a
 * deliberate change, which must be called out in the PR.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect } from 'vitest';

export function expectGoldenJson(actual: unknown, file: URL): void {
  const text = JSON.stringify(actual, null, 2) + '\n';
  if (process.env.UPDATE_GOLDEN === '1' || !existsSync(file)) {
    if (process.env.UPDATE_GOLDEN !== '1') throw new Error(`Missing golden file ${file.pathname}; run with UPDATE_GOLDEN=1 to create it, then check it by hand.`);
    writeFileSync(file, text);
    return;
  }
  expect(JSON.parse(text)).toEqual(JSON.parse(readFileSync(file, 'utf8')));
}

export function expectGoldenText(actual: string, file: URL): void {
  if (process.env.UPDATE_GOLDEN === '1') {
    writeFileSync(file, actual);
    return;
  }
  if (!existsSync(file)) throw new Error(`Missing golden file ${file.pathname}; run with UPDATE_GOLDEN=1 to create it, then check it by hand.`);
  expect(actual).toBe(readFileSync(file, 'utf8'));
}
