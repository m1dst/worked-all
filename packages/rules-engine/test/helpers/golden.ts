/**
 * Golden-file comparison (002 T009).
 *
 * - JSON expectations (`expected.json`) are HAND-COMPUTED and are never written by tests: a
 *   result the engine produced can't prove the engine right. Edit them by hand (or via
 *   scripts/make-preset-fixtures.ts, whose numbers are hand tables).
 * - Text goldens (`rules.expected.md`) may be regenerated with UPDATE_GOLDEN=1, and must then be
 *   read by a person before committing; the PR says so.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect } from 'vitest';

export function expectGoldenJson(actual: unknown, file: URL): void {
  if (!existsSync(file))
    throw new Error(`Missing hand-computed expectations ${file.pathname}. Write them by hand; they are never generated from engine output.`);
  expect(JSON.parse(JSON.stringify(actual))).toEqual(JSON.parse(readFileSync(file, 'utf8')));
}

export function expectGoldenText(actual: string, file: URL): void {
  if (process.env.UPDATE_GOLDEN === '1') {
    writeFileSync(file, actual);
    return;
  }
  if (!existsSync(file)) throw new Error(`Missing golden file ${file.pathname}; run with UPDATE_GOLDEN=1 to create it, then read it before committing.`);
  expect(actual).toBe(readFileSync(file, 'utf8'));
}
