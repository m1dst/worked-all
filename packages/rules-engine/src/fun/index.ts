/**
 * 026 (ADR-0027; research R3, R4): rank every entrant's measures into the fun awards. Equal values
 * are joint winners (listed by callsign); the runners-up are the next distinct value; a kind whose
 * data the contest or its contacts lack, or that nobody can win, is not given, with the reason.
 */
import type { CompiledContest } from '../compile/compile.js';
import { FUN_KINDS, funFigure, type FunKindId } from './kinds.js';
import { funContext, LUCKY_CHARM_MINIMUM, measureEntrant, type EntrantMeasures, type FunEntrantInput } from './measure.js';

export interface FunWinner {
  playerId: number;
  callsign: string;
  measure: number;
  figure: string;
}

export type FunKindResult =
  | { kind: FunKindId; label: string; given: true; winners: FunWinner[]; runnersUp: { callsign: string; measure: number }[] }
  | { kind: FunKindId; label: string; given: false; reason: string };

const byCall = (a: { callsign: string }, b: { callsign: string }) => (a.callsign < b.callsign ? -1 : a.callsign > b.callsign ? 1 : 0);

const NOBODY = 'nobody qualifies';

/** Why a kind can't be given at all, before looking at the measures. */
function dataReason(kind: FunKindId, ms: EntrantMeasures[], cc: CompiledContest): string | null {
  const ctx = funContext(cc);
  const any = (k: keyof EntrantMeasures['seen']) => ms.some((m) => m.seen[k]);
  switch (kind) {
    case 'sniper':
      return ctx.hasPeriods ? null : 'the contest has no scoring periods';
    case 'lucky-charm':
      if (!ctx.hasBonuses) return 'the contest has no bonuses';
      return ms.length > 0 && !ms.some((m) => m.counted >= LUCKY_CHARM_MINIMUM) ? `nobody has ${LUCKY_CHARM_MINIMUM} or more contacts` : null;
    case 'wordsmith':
      return ctx.letterBoards.size > 0 ? null : 'no board scores contacts by letter values';
    case 'club-spirit':
      return ctx.hasMembersList ? null : 'the contest has no members list';
    case 'long-hauler':
      return ms.length === 0 || any('distance') ? null : 'no contact has a distance from two locators';
    case 'miles-per-watt':
      return ms.length === 0 || any('distancePower') ? null : 'no contact has both a distance from two locators and a transmit power';
    case 'grid-collector':
      return ms.length === 0 || any('grid') ? null : 'no contact has a locator';
    case 'island-hopper':
      return ms.length === 0 || any('iota') ? null : 'no contact carries an IOTA reference';
    case 'globetrotter':
    case 'zone-ranger':
      return ms.length === 0 || any('country') ? null : 'the reference data places no contact';
    default:
      return null;
  }
}

function rank(kind: FunKindId, label: string, lowerWins: boolean, ms: EntrantMeasures[]): FunKindResult {
  let pool = ms.flatMap((m) => {
    const x = m.measures[kind];
    return x ? [{ m, x }] : [];
  });
  if (kind === 'sniper') {
    // Only those who scored in the most periods (research R3); nobody with no scoring period.
    const most = Math.max(0, ...pool.map((p) => p.x.detail?.periods ?? 0));
    pool = most > 0 ? pool.filter((p) => (p.x.detail?.periods ?? 0) === most && p.x.value > 0) : [];
  } else pool = pool.filter((p) => p.x.value > 0);
  if (pool.length === 0) return { kind, label, given: false, reason: NOBODY };

  const values = [...new Set(pool.map((p) => p.x.value))].sort((a, b) => (lowerWins ? a - b : b - a));
  const at = (v: number | undefined) => pool.filter((p) => p.x.value === v).sort((a, b) => byCall(a.m, b.m));
  const winners = at(values[0]).map(({ m, x }) => ({
    playerId: m.playerId,
    callsign: m.callsign,
    measure: x.value,
    figure: funFigure(kind, x.value, x.detail),
  }));
  const runnersUp = values.length > 1 ? at(values[1]).map(({ m, x }) => ({ callsign: m.callsign, measure: x.value })) : [];
  return { kind, label, given: true, winners, runnersUp };
}

/** The fun awards for these entrants, for the kinds asked for, in the list's order. */
export function funAwards(cc: CompiledContest, entrants: readonly FunEntrantInput[], kinds: readonly FunKindId[]): FunKindResult[] {
  const ctx = funContext(cc);
  const ms = [...entrants].sort(byCall).map((e) => measureEntrant(cc, ctx, e));
  const wanted = new Set(kinds);
  return FUN_KINDS.filter((k) => wanted.has(k.id)).map((k) => {
    const reason = dataReason(k.id, ms, cc);
    return reason ? { kind: k.id, label: k.label, given: false as const, reason } : rank(k.id, k.label, k.lowerWins, ms);
  });
}

export { funContext, measureEntrant, LUCKY_CHARM_MINIMUM, type EntrantMeasures, type FunEntrantInput, type FunMeasure } from './measure.js';
