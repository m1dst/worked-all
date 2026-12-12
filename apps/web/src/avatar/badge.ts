/**
 * 027 (FR-001–FR-003; research R10): the callsign badge every entrant has until an organiser
 * approves a photo: the last three characters of the base callsign (prefix such as "EA8/" and
 * suffix such as "/P" removed, as scoring removes them), in one of eight theme colours chosen by
 * the base callsign, so the same entrant always gets the same badge.
 */
import { baseCallsign } from '@sdarc/radio-kit/ham';

export const BADGE_COLOURS = 8;

/** FNV-1a: a small, stable hash; good enough to spread callsigns over the colours. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function badgeOf(callsign: string): { text: string; colour: number } {
  const plain = callsign.toUpperCase().replace(/[^A-Z0-9/]/g, '');
  const base = baseCallsign(plain) ?? plain.replace(/\//g, '');
  const text = base.slice(-3) || '?';
  return { text, colour: fnv1a(base || '?') % BADGE_COLOURS };
}
