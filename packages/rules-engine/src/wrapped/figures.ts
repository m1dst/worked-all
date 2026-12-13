/**
 * 029 (ADR-0030; data-model.md "Card figures"): one member's Year on the Air from their contacts
 * that count. Pure and deterministic: the same contacts, in any order, give byte-identical JSON.
 *
 * Two passes: `prepareMember` enriches the contacts once and gives the club comparisons what they
 * need (`basics`); `memberYear` then works out every card with the club's context.
 */
import { lookup, type CountryTable, type LookupResult } from '@sdarc/radio-kit/dxcc';
import { flagForEntity } from '@sdarc/radio-kit/flags';
import { BANDS, distanceKm, locatorCentre, modeGroup } from '@sdarc/radio-kit/ham';
import type { EngineQso } from '../types.js';
import { linesFor } from './lines.js';
import { personalityOf } from './personality.js';
import type { ClubContext, MapPoint, MemberBasics, MemberInput, MemberYear, ModeGroups, WrappedPeriod } from './types.js';

/** Fewer contacts than this: the short version (spec US1 scenario 6). */
export const SHORT_BELOW = 10;
/** Grid squares listed for the card (the count covers them all). */
export const MAX_SQUARES = 100;
/** Top countries shown on the "Around the world" card. */
export const TOP_COUNTRIES = 5;
/** The six inhabited continents for the "worked all continents" badge. */
export const ALL_CONTINENTS = ['AF', 'AS', 'EU', 'NA', 'OC', 'SA'] as const;

interface Place {
  prefix: string;
  name: string;
  continent: string;
  zone: number;
  lat: number;
  lon: number;
}

interface Enriched {
  q: EngineQso;
  month: number;
  place: Place | null;
  grid4: string | null;
  /** Distance from both locators only (research R4); never from country centres. */
  km: number | null;
}

export interface PreparedMember {
  input: MemberInput;
  basics: MemberBasics;
  now: Enriched[];
  earlier: Enriched[];
  /** The member's own continent, from their callsign, when known. */
  home: string | null;
}

const BAND_ORDER = new Map(BANDS.map((b, i) => [b.band, i]));
const bandRank = (b: string) => BAND_ORDER.get(b) ?? BANDS.length;
const byBand = (a: string, b: string) => bandRank(a) - bandRank(b) || (a < b ? -1 : a > b ? 1 : 0);
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byTime = (a: Enriched, b: Enriched) => a.q.qso.qsoAt - b.q.qso.qsoAt || byText(a.q.fingerprint, b.q.fingerprint);

function placeOf(r: LookupResult): Place | null {
  if (r.kind !== 'entity') return null;
  return { prefix: r.entity.primaryPrefix, name: r.entity.name, continent: r.continent, zone: r.cqZone, lat: r.lat, lon: r.lon };
}

function enrichAll(table: CountryTable, qs: readonly EngineQso[], cache: Map<string, Place | null>): Enriched[] {
  const out = qs.map((q): Enriched => {
    const call = q.qso.workedCallsign;
    let place = cache.get(call);
    if (place === undefined) cache.set(call, (place = placeOf(lookup(table, call))));
    const loc = q.qso.locator;
    const grid4 = loc && loc.length >= 4 ? loc.slice(0, 4).toUpperCase() : null;
    const a = locatorCentre(q.qso.extra?.myGrid);
    const b = locatorCentre(loc);
    const d = a && b ? distanceKm(a, b) : null;
    return { q, month: new Date(q.qso.qsoAt * 1000).getUTCMonth(), place, grid4, km: d === null ? null : Math.round(d) };
  });
  return out.sort(byTime);
}

const emptyGroups = (): ModeGroups => ({ cw: 0, phone: 0, digital: 0, other: 0 });

/** First pass: enrich once and summarise for the club comparisons. */
export function prepareMember(input: MemberInput, table: CountryTable, choice: MemberBasics['choice']): PreparedMember {
  const cache = new Map<string, Place | null>();
  const now = enrichAll(table, input.contacts, cache);
  const earlier = enrichAll(table, input.earlier, cache);
  const months = new Array<number>(12).fill(0);
  const bands = new Map<string, number>();
  const modes = emptyGroups();
  const entities = new Set<string>();
  const points = new Map<string, MapPoint>();
  for (const e of now) {
    months[e.month]!++;
    bands.set(e.q.qso.band, (bands.get(e.q.qso.band) ?? 0) + 1);
    modes[modeGroup(e.q.qso.mode)]++;
    if (e.place) {
      entities.add(e.place.prefix);
      if (!points.has(e.place.prefix)) points.set(e.place.prefix, [e.place.prefix, Math.round(e.place.lat), Math.round(e.place.lon)]);
    }
  }
  const home = placeOf(lookup(table, input.callsign))?.continent ?? null;
  return {
    input,
    now,
    earlier,
    home,
    basics: {
      playerId: input.playerId,
      callsign: input.callsign,
      contacts: now.length,
      entities,
      months,
      bands,
      modes,
      points: [...points.values()].sort((a, b) => byText(a[0], b[0])),
      choice,
    },
  };
}

/** The key with the highest count; ties go to the first in `order`. */
function topOf<K>(counts: Map<K, number>, order: (a: K, b: K) => number): K | undefined {
  let best: K | undefined;
  let n = -1;
  for (const k of [...counts.keys()].sort(order)) {
    const c = counts.get(k)!;
    if (c > n) [best, n] = [k, c];
  }
  return best;
}

function tally<K>(items: Iterable<K>): Map<K, number> {
  const m = new Map<K, number>();
  for (const k of items) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
}

/** The first item of a comma-separated reference list (as the engine's reference fields do). */
const firstRef = (v: string | undefined) => {
  const r = v?.split(',')[0]?.trim();
  return r ? r.toUpperCase() : null;
};

/** "More than N% of the club" (research R8): ≥ 5 members compared, floored to 10s, shown 10–90. */
export function percentileOf(contacts: number, counts: readonly number[]): number | undefined {
  if (counts.length < 5) return undefined;
  const below = counts.filter((c) => c < contacts).length;
  const pct = Math.floor((below / counts.length) * 10) * 10;
  return pct >= 10 && pct <= 90 ? pct : undefined;
}

function shiftYear(t: number, by: number): number {
  const d = new Date(t * 1000);
  d.setUTCFullYear(d.getUTCFullYear() + by);
  return Math.floor(d.getTime() / 1000);
}

/** Second pass: every card's figures, with the club's context. */
export function memberYear(p: PreparedMember, ctx: ClubContext, period: WrappedPeriod): MemberYear {
  const { now, earlier, input } = p;
  const contacts = now.length;
  const hasEarlier = earlier.length > 0;

  // The big number.
  const prevFrom = shiftYear(period.from, -1);
  const prevTo = shiftYear(period.to, -1);
  const lastYearN = earlier.filter((e) => e.q.qso.qsoAt >= prevFrom && e.q.qso.qsoAt < prevTo).length;
  const percentile = percentileOf(contacts, ctx.counts);
  const big: MemberYear['big'] = {
    ...(lastYearN > 0 ? { lastYear: lastYearN } : {}),
    ...(percentile !== undefined ? { percentile } : {}),
  };

  // Your rhythm.
  const months = [...p.basics.months];
  let top = 0;
  for (let i = 1; i < 12; i++) if (months[i]! > months[top]!) top = i;

  const out: MemberYear = {
    v: 1,
    callsign: input.callsign,
    contacts,
    ...(contacts < SHORT_BELOW ? { short: true as const } : {}),
    big,
    rhythm: { months, top: top + 1 },
    personality: { id: 'all-rounder' },
    lines: {},
  };

  if (contacts > 0) {
    // Bands.
    const bands = p.basics.bands as Map<string, number>;
    const earlierBands = new Set(earlier.map((e) => e.q.qso.band));
    const newBands = hasEarlier ? [...bands.keys()].filter((b) => !earlierBands.has(b)).sort(byBand) : [];
    out.bands = {
      top: topOf(bands, byBand)!,
      count: bands.size,
      share: [...bands.keys()].sort(byBand).map((b) => [b, bands.get(b)!] as [string, number]),
      ...(newBands.length ? { newBands } : {}),
    };

    // Modes.
    const modes = tally(now.map((e) => e.q.qso.mode));
    const earlierModes = new Set(earlier.map((e) => e.q.qso.mode));
    const newModes = hasEarlier ? [...modes.keys()].filter((m) => !earlierModes.has(m)).sort(byText) : [];
    out.modes = { top: topOf(modes, byText)!, groups: { ...p.basics.modes }, ...(newModes.length ? { newModes } : {}) };
  }

  // Around the world.
  const placed = now.filter((e) => e.place);
  if (placed.length) {
    const byPrefix = tally(placed.map((e) => e.place!.prefix));
    const names = new Map(placed.map((e) => [e.place!.prefix, e.place!.name]));
    const continents = [...new Set(placed.map((e) => e.place!.continent))].sort(byText);
    const zones = new Set(placed.map((e) => e.place!.zone));
    const top5 = [...byPrefix.keys()]
      .sort((a, b) => byPrefix.get(b)! - byPrefix.get(a)! || byText(names.get(a)!, names.get(b)!))
      .slice(0, TOP_COUNTRIES)
      .map((prefix) => ({ prefix, name: names.get(prefix)!, flag: flagForEntity(prefix), n: byPrefix.get(prefix)! }));
    out.world = {
      countries: byPrefix.size,
      continents,
      allContinents: ALL_CONTINENTS.every((c) => continents.includes(c)),
      zones: zones.size,
      top: top5,
      points: [...p.basics.points],
    };
  }

  // New for you.
  if (hasEarlier && contacts > 0) {
    const oldC = new Set(earlier.flatMap((e) => (e.place ? [e.place.prefix] : [])));
    const oldZ = new Set(earlier.flatMap((e) => (e.place ? [e.place.zone] : [])));
    const oldG = new Set(earlier.flatMap((e) => (e.grid4 ? [e.grid4] : [])));
    const countries = [...new Set(placed.map((e) => e.place!.prefix))].filter((c) => !oldC.has(c)).sort(byText);
    const zones = [...new Set(placed.map((e) => e.place!.zone))].filter((z) => !oldZ.has(z)).sort((a, b) => a - b);
    const grids = new Set(now.flatMap((e) => (e.grid4 && !oldG.has(e.grid4) ? [e.grid4] : []))).size;
    if (countries.length || zones.length || grids) out.newForYou = { countries, zones, grids };
  }

  // Furthest contact (exact distances only; the earliest wins a tie) and best km per watt.
  let far: Enriched | null = null;
  let perWatt = 0;
  for (const e of now) {
    if (e.km === null) continue;
    if (!far || e.km > far.km!) far = e;
    const w = e.q.qso.extra?.txPower;
    if (w !== undefined && w > 0) perWatt = Math.max(perWatt, Math.round(e.km / w));
  }
  if (far) {
    out.furthest = {
      km: far.km!,
      call: far.q.qso.workedCallsign,
      band: far.q.qso.band,
      ...(far.place ? { prefix: far.place.prefix } : {}),
      ...(perWatt > 0 ? { kmPerWatt: perWatt } : {}),
    };
  }

  // Rarest catch (research R8): fewest compared members, then name.
  if (placed.length && ctx.entityMembers.size) {
    let best: Place | null = null;
    let bestN = Infinity;
    const seen = new Set<string>();
    const candidates = placed.map((e) => e.place!).filter((pl) => !seen.has(pl.prefix) && seen.add(pl.prefix));
    for (const pl of candidates.sort((a, b) => byText(a.name, b.name))) {
      const n = ctx.entityMembers.get(pl.prefix) ?? 1;
      if (n < bestN) [best, bestN] = [pl, n];
    }
    if (best) out.rarest = { prefix: best.prefix, name: best.name, flag: flagForEntity(best.prefix), ...(bestN >= 2 ? { members: bestN } : {}) };
  }

  // QSO buddy.
  const calls = tally(now.map((e) => e.q.qso.workedCallsign));
  const buddy = topOf(calls, byText);
  if (buddy !== undefined && calls.get(buddy)! >= 2) {
    const own = input.callsign;
    const clubMembersWorked = [...calls.keys()].filter((c) => c !== own && ctx.clubCallsigns.has(c)).length;
    out.buddy = { call: buddy, n: calls.get(buddy)!, clubMembersWorked };
  }

  // Grid squares.
  const squares = [...new Set(now.flatMap((e) => (e.grid4 ? [e.grid4] : [])))].sort(byText);
  if (squares.length) out.grids = { count: squares.length, squares: squares.slice(0, MAX_SQUARES) };

  // Out and about.
  const refs = (k: 'potaRef' | 'sotaRef' | 'wwffRef' | 'iota') =>
    new Set(now.flatMap((e) => (firstRef(e.q.qso.extra?.[k]) ? [firstRef(e.q.qso.extra?.[k])!] : []))).size;
  const outdoors = {
    pota: refs('potaRef'),
    sota: refs('sotaRef'),
    wwff: refs('wwffRef'),
    iota: refs('iota'),
    satellite: now.filter((e) => e.q.qso.extra?.propMode?.toUpperCase() === 'SAT' || !!e.q.qso.extra?.satName).length,
  };
  if (Object.values(outdoors).some((n) => n > 0)) out.outdoors = outdoors;

  // Your schemes.
  if (input.schemes.length) out.schemes = input.schemes.map((s) => ({ ...s, fun: [...s.fun] }));

  const outside = p.home ? placed.filter((e) => e.place!.continent !== p.home).length : 0;
  out.personality = { id: personalityOf(out, outside) };
  out.lines = linesFor(out, period);
  return out;
}
