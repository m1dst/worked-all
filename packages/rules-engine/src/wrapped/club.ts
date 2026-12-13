/**
 * 029 (research R8; data-model.md "Club figures"): the club's side of the comparisons and the club
 * card. Members who chose `none` or had no contacts are left out of both.
 */
import { BANDS } from '@sdarc/radio-kit/ham';
import type { ClubContext, ClubYear, MapPoint, MemberBasics } from './types.js';

/** The club card isn't published with fewer members taking part (FR-016). */
export const CLUB_MIN_MEMBERS = 3;

const compared = (all: readonly MemberBasics[]) => all.filter((b) => b.choice !== 'none' && b.contacts > 0);

export function clubContext(all: readonly MemberBasics[], clubCallsigns: ReadonlySet<string>): ClubContext {
  const ms = compared(all);
  const entityMembers = new Map<string, number>();
  for (const b of ms) for (const e of b.entities) entityMembers.set(e, (entityMembers.get(e) ?? 0) + 1);
  return { counts: ms.map((b) => b.contacts).sort((a, b) => a - b), entityMembers, clubCallsigns };
}

const ORDER = new Map(BANDS.map((b, i) => [b.band, i]));

/** The club card, or null with fewer than `CLUB_MIN_MEMBERS` members taking part. */
export function clubYear(all: readonly MemberBasics[]): ClubYear | null {
  const ms = compared(all);
  if (ms.length < CLUB_MIN_MEMBERS) return null;
  const months = new Array<number>(12).fill(0);
  const bands = new Map<string, number>();
  const modes = { cw: 0, phone: 0, digital: 0, other: 0 };
  const points = new Map<string, MapPoint>();
  for (const b of ms) {
    b.months.forEach((n, i) => (months[i]! += n));
    for (const [k, n] of b.bands) bands.set(k, (bands.get(k) ?? 0) + n);
    for (const k of ['cw', 'phone', 'digital', 'other'] as const) modes[k] += b.modes[k];
    for (const p of b.points) if (!points.has(p[0])) points.set(p[0], p);
  }
  let top = 0;
  for (let i = 1; i < 12; i++) if (months[i]! > months[top]!) top = i;
  const rank = (x: string) => ORDER.get(x) ?? BANDS.length;
  return {
    v: 1,
    members: ms.length,
    contacts: ms.reduce((s, b) => s + b.contacts, 0),
    countries: points.size,
    points: [...points.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
    topMonth: top + 1,
    bands: [...bands.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || (a[0] < b[0] ? -1 : 1)),
    modes,
    publicMembers: ms
      .filter((b) => b.choice === 'public')
      .map((b) => b.callsign)
      .sort(),
  };
}
