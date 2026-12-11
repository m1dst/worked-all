/**
 * 026 (ADR-0027; research R2, R3): one entrant's fun award measures, from the contacts that count
 * (those giving at least one candidate credit) and their credits. Pure.
 */
import { baseCallsign } from '@sdarc/radio-kit/ham';
import type { CompiledContest } from '../compile/compile.js';
import { enrichFields } from '../enrich/enrich.js';
import { mapQso } from '../score/map.js';
import type { Contest } from '../schema/types.js';
import type { EngineQso, EntrantContext, Epoch } from '../types.js';
import type { FunFigureDetail, FunKindId } from './kinds.js';

export interface FunEntrantInput {
  playerId: number;
  callsign: string;
  entrant: EntrantContext;
  /** The entrant's stored contacts in the contest window, without excluded (disallowed) ones. */
  contacts: readonly EngineQso[];
}

export interface FunMeasure {
  value: number;
  detail?: FunFigureDetail;
}

/** Which kinds of data any of the entrant's counting contacts carried. */
export interface FunSeen {
  distance: boolean;
  distancePower: boolean;
  country: boolean;
  grid: boolean;
  iota: boolean;
}

export interface EntrantMeasures {
  playerId: number;
  callsign: string;
  counted: number;
  measures: Partial<Record<FunKindId, FunMeasure>>;
  seen: FunSeen;
}

/** What the contest offers, worked out once (the data rules of research R3). */
export interface FunContext {
  hasPeriods: boolean;
  periodsAreMonths: boolean;
  hasBonuses: boolean;
  hasMembersList: boolean;
  /** Boards whose contacts score by letter values (023). */
  letterBoards: ReadonlySet<string>;
}

export const LUCKY_CHARM_MINIMUM = 20;

const FIELDS = ['country', 'countryName', 'cqZone', 'grid4', 'iota', 'isMember', 'baseCall', 'distanceKm', 'distanceApprox', 'txPower'];

type Points = Contest['points'];

const isLetterValues = (p: Points | undefined) => !!p && typeof p.value !== 'number' && p.value.fn === 'letterValues';

const hasMultipliers = (p: Points | undefined) => !!p && (p.multipliers?.length ?? 0) > 0;

function monthStart(t: Epoch): boolean {
  const d = new Date(t * 1000);
  return d.getUTCDate() === 1 && d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
}

function isCalendarMonth(start: Epoch, end: Epoch): boolean {
  if (!monthStart(start) || !monthStart(end)) return false;
  const a = new Date(start * 1000);
  const b = new Date(end * 1000);
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() === 1;
}

export function funContext(cc: CompiledContest): FunContext {
  const contest = cc.contest;
  const segments = contest.period.segments ?? [];
  const pointsOfBoard = (b: Contest['leaderboards'][number]): Points | undefined => {
    const seg = b.segment ? segments.find((s) => s.id === b.segment) : undefined;
    return seg?.rules?.points ?? contest.points;
  };
  return {
    hasPeriods: cc.segments.length > 0,
    periodsAreMonths: cc.segments.length > 0 && cc.segments.every((s) => isCalendarMonth(s.start, s.end)),
    hasBonuses: hasMultipliers(contest.points) || segments.some((s) => hasMultipliers(s.rules?.points)) || !!contest.secretBonuses,
    hasMembersList: !!cc.ref.lists['members'],
    letterBoards: new Set(contest.leaderboards.filter((b) => isLetterValues(pointsOfBoard(b))).map((b) => b.id)),
  };
}

const DAY = 86_400;
const dateOf = (t: Epoch) => new Date(t * 1000).toISOString().slice(0, 10);

/** The longest run of consecutive day numbers. */
function longestRun(days: number[]): number {
  let best = 0;
  let run = 0;
  let prev = Number.NaN;
  for (const d of days) {
    run = d === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export function measureEntrant(cc: CompiledContest, ctx: FunContext, input: FunEntrantInput): EntrantMeasures {
  const own = baseCallsign(input.callsign) ?? input.callsign;
  const seen: FunSeen = { distance: false, distancePower: false, country: false, grid: false, iota: false };
  // Sorted by time then fingerprint, so "first" and "earliest" never depend on input order.
  const contacts = [...input.contacts].sort(
    (a, b) => a.qso.qsoAt - b.qso.qsoAt || (a.fingerprint < b.fingerprint ? -1 : a.fingerprint > b.fingerprint ? 1 : 0),
  );

  let counted = 0;
  let night = 0;
  let members = 0;
  let onBonus = 0;
  let wordsmith = 0;
  let far: { km: number; country?: string } | null = null;
  let kmPerWatt = 0;
  const perDay = new Map<string, number>();
  const dayNumbers = new Set<number>();
  const periods = new Set<string>();
  const bands = new Set<string>();
  const modes = new Set<string>();
  const countries = new Set<string>();
  const zones = new Set<number>();
  const grids = new Set<string>();
  const islands = new Set<string>();

  for (const eq of contacts) {
    const e = enrichFields(cc, eq, FIELDS);
    const credits = mapQso(cc, e, input.entrant);
    if (credits.length === 0) continue;
    counted++;
    const t = eq.qso.qsoAt;
    const v = e.values;

    const date = dateOf(t);
    perDay.set(date, (perDay.get(date) ?? 0) + 1);
    dayNumbers.add(Math.floor(t / DAY));
    if (new Date(t * 1000).getUTCHours() < 5) night++;
    const seg = ctx.hasPeriods ? cc.segmentAt(t) : undefined;
    if (seg !== undefined) periods.add(seg);

    bands.add(eq.qso.band);
    modes.add(eq.qso.mode);
    if (typeof v.country === 'string') {
      countries.add(v.country);
      seen.country = true;
    }
    if (typeof v.cqZone === 'number') zones.add(v.cqZone);
    if (typeof v.grid4 === 'string') {
      grids.add(v.grid4.toUpperCase());
      seen.grid = true;
    }
    if (typeof v.iota === 'string' && v.iota) {
      islands.add(v.iota.toUpperCase());
      seen.iota = true;
    }
    if (v.isMember === true && v.baseCall !== own) members++;

    if (typeof v.distanceKm === 'number' && v.distanceApprox === false) {
      seen.distance = true;
      if (!far || v.distanceKm > far.km) far = { km: v.distanceKm, ...(typeof v.countryName === 'string' ? { country: v.countryName } : {}) };
      if (typeof v.txPower === 'number' && v.txPower > 0) {
        seen.distancePower = true;
        kmPerWatt = Math.max(kmPerWatt, v.distanceKm / v.txPower);
      }
    }

    if (credits.some((cr) => cr.multiplierLabel !== undefined)) onBonus++;
    for (const cr of credits) if (ctx.letterBoards.has(cr.board)) wordsmith = Math.max(wordsmith, cr.points);
  }

  const measures: Partial<Record<FunKindId, FunMeasure>> = {};
  measures.grinder = { value: counted };
  if (ctx.hasPeriods) measures.sniper = { value: counted, detail: { periods: periods.size, periodsAreMonths: ctx.periodsAreMonths } };
  if (far) measures['long-hauler'] = { value: far.km, ...(far.country ? { detail: { country: far.country } } : {}) };
  measures.globetrotter = { value: countries.size };
  measures['never-off-air'] = { value: perDay.size };
  if (ctx.hasBonuses && counted >= LUCKY_CHARM_MINIMUM) measures['lucky-charm'] = { value: Math.round((100 * onBonus) / counted) };
  measures['night-owl'] = { value: night };
  let best: [string, number] | null = null;
  for (const [d, n] of [...perDay].sort(([a], [b]) => (a < b ? -1 : 1))) if (!best || n > best[1]) best = [d, n];
  measures.marathon = best ? { value: best[1], detail: { day: best[0] } } : { value: 0 };
  measures['iron-streak'] = { value: longestRun([...dayNumbers].sort((a, b) => a - b)) };
  measures['band-hopper'] = { value: bands.size };
  measures['mode-master'] = { value: modes.size };
  measures['zone-ranger'] = { value: zones.size };
  measures['grid-collector'] = { value: grids.size };
  measures['island-hopper'] = { value: islands.size };
  if (seen.distancePower) measures['miles-per-watt'] = { value: Math.round(kmPerWatt) };
  if (ctx.hasMembersList) measures['club-spirit'] = { value: members };
  if (ctx.letterBoards.size > 0) measures.wordsmith = { value: wordsmith };

  return { playerId: input.playerId, callsign: input.callsign, counted, measures, seen };
}
