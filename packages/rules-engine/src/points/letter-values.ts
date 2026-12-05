/**
 * 023 (ADR-0023): letter-value points. A credit scores the characters of a callsign, each worth its
 * value in the contest's table, like a Scrabble word. Digits score their face value unless the table
 * gives them; any other character scores 0.
 */
import type { LetterValues } from '../schema/types.js';
import { isRecord, ptr, type Issues } from '../validate/issues.js';

export interface LetterValueResult {
  total: number;
  parts: { ch: string; value: number }[];
}

const LETTER = /^[A-Z]$/;
const DIGIT = /^[0-9]$/;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** The value of one character under `lv`. */
export function charValue(ch: string, lv: LetterValues): number {
  if (LETTER.test(ch)) return Object.hasOwn(lv.values, ch) ? lv.values[ch]! : 0;
  if (DIGIT.test(ch)) return (lv.digits ?? 'face') === 'face' ? Number(ch) : Object.hasOwn(lv.values, ch) ? lv.values[ch]! : 0;
  return 0;
}

/** The value of a callsign, with each character's part (for explanations and tiles). */
export function letterValue(call: string, lv: LetterValues): LetterValueResult {
  const parts = [...call.toUpperCase()].map((ch) => ({ ch, value: charValue(ch, lv) }));
  return { total: parts.reduce((n, p) => n + p.value, 0), parts };
}

/** Semantic checks of a `{ fn: "letterValues" }` points value at `path` (structure is checked by the spec). */
export function checkLetterValues(v: unknown, path: string, issues: Issues): void {
  if (!isRecord(v) || v.fn !== 'letterValues' || !isRecord(v.values)) return;
  const valuesPath = ptr(path, 'values');
  const face = (v.digits ?? 'face') === 'face';
  for (const key of Object.keys(v.values)) {
    if (!LETTER.test(key) && !DIGIT.test(key)) {
      issues.error('LETTER_VALUES_BAD_KEY', ptr(valuesPath, key), `"${key}" isn't a single capital letter A to Z or a digit 0 to 9`);
      continue;
    }
    if (DIGIT.test(key) && face)
      issues.error(
        'LETTER_VALUES_DIGIT_CONFLICT',
        ptr(valuesPath, key),
        `digits score their face value here; set "digits": "table" to give "${key}" its own value`,
      );
  }
  if (v.partial !== true) {
    const missing = [...ALPHABET].filter((c) => !Object.hasOwn(v.values as object, c));
    if (missing.length)
      issues.error(
        'LETTER_VALUES_INCOMPLETE',
        valuesPath,
        `every letter needs a value (missing: ${missing.join(', ')}); or set "partial": true so missing letters score nothing`,
      );
  }
}
