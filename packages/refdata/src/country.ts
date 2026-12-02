/**
 * Country-file helpers for reference data (contracts/refdata-api.md), on radio-kit's dxcc diff
 * and lookup. `changedCallFilter` is the cheap pre-filter feature 005 runs over stored contacts;
 * `resolvesDifferently` then decides each candidate (research R10).
 */
import { lookup, peekVersionMarker, type CountryFileDiff, type CountryTable } from '@sdarc/radio-kit/dxcc';
import { RefdataError } from './errors.js';

/** The `VERyyyymmdd` marker of a raw file, found without parsing. */
export function peekMarker(rawText: string): string | null {
  return peekVersionMarker(rawText);
}

/** 'VER20261130' → '2026-11-30' (the version id stored and shown everywhere). */
export function versionIdOf(marker: string): string {
  const m = /^VER(\d{4})(\d{2})(\d{2})$/.exec(marker);
  const month = m ? Number(m[2]) : 0;
  const day = m ? Number(m[3]) : 0;
  if (!m || month < 1 || month > 12 || day < 1 || day > 31) throw new RefdataError('REFDATA_INVALID', `Not a country-file version marker: "${marker}"`);
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** True when the call's entity or continent differs between the two tables (zones alone don't count). */
export function resolvesDifferently(oldT: CountryTable, newT: CountryTable, call: string): boolean {
  const a = lookup(oldT, call);
  const b = lookup(newT, call);
  if (a.kind !== b.kind) return true;
  if (a.kind !== 'entity' || b.kind !== 'entity') return false;
  return a.entity.primaryPrefix !== b.entity.primaryPrefix || a.continent !== b.continent;
}

/**
 * A cheap test for "this call might resolve differently under the new version": it may say true
 * for calls that didn't change, never false for calls that did. A call is flagged when it, or its
 * base call, is an affected exact call, or when any of its `/` segments (or the base call with a
 * single-digit call area applied) starts with an affected prefix.
 */
export function changedCallFilter(summary: CountryFileDiff): (call: string) => boolean {
  const exact = new Set(summary.affectedExact);
  const prefixes = new Set(summary.affectedPrefixes);
  const maxLen = Math.max(0, ...summary.affectedPrefixes.map((p) => p.length));
  const startsAffected = (s: string) => {
    for (let len = Math.min(maxLen, s.length); len > 0; len--) if (prefixes.has(s.slice(0, len))) return true;
    return false;
  };
  return (input: string) => {
    const call = input.trim().toUpperCase();
    if (exact.has(call)) return true;
    const segments = call.split('/');
    for (const seg of segments) if (exact.has(seg) || startsAffected(seg)) return true;
    const area = segments.find((s) => /^\d$/.test(s));
    if (area) {
      for (const seg of segments) {
        const m = /^([A-Z0-9]*?)(\d)([A-Z]+)$/.exec(seg);
        if (m && startsAffected(`${m[1]}${area}${m[3]}`)) return true;
      }
    }
    return false;
  };
}
