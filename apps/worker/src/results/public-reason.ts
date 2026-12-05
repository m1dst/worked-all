import { baseCallsign, normalizeCallsign } from '@sdarc/radio-kit/ham';

/**
 * Callsigns other than the entrant's that a public reason seems to name (research R14): a public
 * reason must not reveal who the entrant worked.
 */
export function otherCallsigns(text: string, own: string): string[] {
  const ownBase = baseCallsign(own.toUpperCase());
  const out = new Set<string>();
  for (const token of text.toUpperCase().split(/[^A-Z0-9/]+/)) {
    if (!/[0-9]/.test(token) || !/[A-Z]/.test(token)) continue;
    // Band names (20M, 70CM) look like callsigns to the validator; they aren't stations.
    if (/^[0-9.]+(M|CM|MM)$/.test(token)) continue;
    const n = normalizeCallsign(token);
    const base = n ? baseCallsign(n) : null;
    if (base && base !== ownBase) out.add(n!);
  }
  return [...out];
}
