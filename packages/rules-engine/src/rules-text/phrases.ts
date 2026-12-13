/** British English phrases shared by the rules page and explanations (002 T036). Deterministic: UTC only. */
import type { Epoch } from '../types.js';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAY_NAMES: Record<string, string> = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
  SUN: 'Sunday',
};

const SUFFIX: Record<number, string> = { 1: 'st', 2: 'nd', 3: 'rd' };

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? 'th' : (SUFFIX[n % 10] ?? 'th')}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "1 January 2027" */
export function formatDate(t: Epoch): string {
  const d = new Date(t * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "17:05 UTC" */
export function formatTime(t: Epoch): string {
  const d = new Date(t * 1000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

const isMidnight = (t: Epoch) => t % 86_400 === 0;

/** A start instant: "1 January 2027", or "17:00 UTC on 1 January 2027" when not at midnight. */
export function formatStart(t: Epoch): string {
  return isMidnight(t) ? formatDate(t) : `${formatTime(t)} on ${formatDate(t)}`;
}

/** An exclusive end instant, as the last day it includes: "30 November 2027", or "16:59 UTC on 30 November 2027". */
export function formatEndInclusive(t: Epoch): string {
  return isMidnight(t) ? formatDate(t - 86_400) : `${formatTime(t - 60)} on ${formatDate(t)}`;
}

/** A deadline in a sentence: "by the end of 4 December 2027", or "by 12:00 UTC on 14 September 2016". */
export function byDeadline(t: Epoch): string {
  return isMidnight(t) ? `by the end of ${formatDate(t - 86_400)}` : `by ${formatTime(t)} on ${formatDate(t)}`;
}

/** A deadline: "end of 4 December 2027", or "17:00 UTC on 4 December 2027". */
export function formatDeadline(t: Epoch): string {
  return isMidnight(t) ? `end of ${formatDate(t - 86_400)}` : `${formatTime(t)} on ${formatDate(t)}`;
}

export function joinAnd(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Lower-cases an ordinary first word ("Power category" → "power category") but leaves acronyms alone ("CW/Phone …", "UK county"). */
export const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);

export const capitalise = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** ADIF PROP_MODE values in words. */
export const PROPAGATION: Record<string, string> = {
  RPT: 'repeater',
  SAT: 'satellite',
  INTERNET: 'an internet link',
  ECH: 'EchoLink',
  EME: 'moonbounce (EME)',
  MS: 'meteor scatter',
  RS: 'rain scatter',
  TR: 'tropospheric ducting',
  ES: 'sporadic E',
  F2: 'F2 propagation',
  AUR: 'aurora',
  IRL: 'IRLP',
};

/** Words for credit dimensions ("once per band and mode group"). */
export const DIMENSION_WORDS: Record<string, string> = {
  call: 'station worked',
  baseCall: 'station worked',
  band: 'band',
  bandGroup: 'band group',
  mode: 'mode',
  modeGroup: 'mode group',
  day: 'day',
  date: 'day',
  month: 'month',
  segment: 'period',
  weekOfYear: 'week',
};

/** A bonus's name or time folded for comparison: lower case, no apostrophes, filler words or punctuation. */
export const squash = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/\b(the|on|at|utc)\b/g, '')
    .replace(/[^a-z0-9:]+/g, ' ')
    .trim();
