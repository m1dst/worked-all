/**
 * mapQso / evaluateQso (research R2–R3): decides, per leaderboard, whether one QSO earns a
 * candidate credit, under which key and for how many points, or why not. Uses only the QSO, the
 * compiled rules, reference data and the entrant: the incremental unit (FR-040).
 * Checks run in the precedence order of contracts/explanations.md.
 */
import { baseCallsign } from '@sdarc/radio-kit/ham';
import type { CompiledBoard, CompiledContest, CompiledFilter } from '../compile/compile.js';
import { COUNTRY_FIELDS } from '../registry/fields.js';
import type { Predicate, Scalar } from '../schema/types.js';
import type { CandidateCredit, EnrichedQso, EntrantContext, ExplanationCode } from '../types.js';

export type BoardEvaluation =
  | { board: string; ok: true; credit: CandidateCredit }
  | {
      board: string;
      ok: false;
      code: Exclude<ExplanationCode, 'COUNTED' | 'ALREADY_CREDITED'>;
      /** FIELD_MISSING / ENTITY_UNKNOWN: the field that was missing. */
      field?: string;
      /** Which rule failed: entry vs board (eligibility), excluded vs only (propagation), excluded vs operator (station), segment (period). */
      reason?: 'entry' | 'board' | 'excluded' | 'only' | 'operator' | 'segment';
      /** BAND_EXCLUDED / MODE_EXCLUDED / PROPAGATION_EXCLUDED: what is allowed or excluded. */
      values?: string[];
      /** FILTER_NOT_MET: the condition that failed. */
      predicate?: Predicate;
    };

/** Does this entrant belong on this leaderboard at all? (Entrants who don't are left out of its standings.) */
export function isOnBoard(cc: CompiledContest, boardId: string, entrant: EntrantContext): boolean {
  const board = cc.boards.find((b) => b.id === boardId);
  return board !== undefined && cc.entryTest(entrant) && board.entrantTest(entrant);
}

export function evaluateQso(cc: CompiledContest, eq: EnrichedQso, entrant: EntrantContext): BoardEvaluation[] {
  return cc.boards.map((b) => evaluateBoard(cc, b, eq, entrant));
}

export function mapQso(cc: CompiledContest, eq: EnrichedQso, entrant: EntrantContext): CandidateCredit[] {
  const out: CandidateCredit[] = [];
  for (const b of cc.boards) {
    const r = evaluateBoard(cc, b, eq, entrant);
    if (r.ok) out.push(r.credit);
  }
  return out;
}

type Fail = Extract<BoardEvaluation, { ok: false }>;

function evaluateBoard(cc: CompiledContest, board: CompiledBoard, eq: EnrichedQso, entrant: EntrantContext): BoardEvaluation {
  const fail = (code: Fail['code'], detail: Omit<Fail, 'board' | 'ok' | 'code'> = {}): Fail => ({ board: board.id, ok: false, code, ...detail });
  const v = eq.values;
  const t = eq.qsoAt;

  // 1. Entrant eligibility.
  if (!cc.entryTest(entrant)) return fail('ENTRANT_NOT_ELIGIBLE', { reason: 'entry' });
  if (!board.entrantTest(entrant)) return fail('ENTRANT_NOT_ELIGIBLE', { reason: 'board' });

  // 2. Period (start inclusive, end exclusive), and the board's segment.
  if (t < cc.period.start || t >= cc.period.end) return fail('OUTSIDE_PERIOD');
  if (board.segment && (t < board.segment.start || t >= board.segment.end)) return fail('OUTSIDE_PERIOD', { reason: 'segment' });

  const segId = cc.segments.length ? cc.segmentAt(t) : undefined;
  const segFilter = segId ? cc.segments.find((s) => s.id === segId)?.filter : null;
  const filters: CompiledFilter[] = segFilter ? [...board.filters, segFilter] : board.filters;

  // 3–6. Bands, modes, propagation, station.
  for (const f of filters) if (f.bands && !f.bands.has(eq.source.qso.band)) return fail('BAND_EXCLUDED', { values: [...f.bands] });
  for (const f of filters) if (f.modes && !f.modes.has(eq.source.qso.mode)) return fail('MODE_EXCLUDED', { values: [...f.modes] });
  const prop = eq.source.qso.extra?.propMode;
  for (const f of filters) {
    if (f.propExclude && prop !== undefined && f.propExclude.has(prop)) return fail('PROPAGATION_EXCLUDED', { reason: 'excluded', values: [prop] });
    if (f.propOnly && (prop === undefined || !f.propOnly.has(prop))) return fail('PROPAGATION_EXCLUDED', { reason: 'only', values: [...f.propOnly] });
  }
  const rawStation = eq.source.qso.stationCallsign ?? eq.source.stationCall;
  const stationBase = baseCallsign(rawStation) ?? rawStation;
  // Station rules are about your own transmissions; for a short-wave listener the logged station is the one heard.
  for (const f of entrant.swl ? [] : filters) {
    if (f.excludeStations && (f.excludeStations.has(rawStation) || f.excludeStations.has(stationBase))) return fail('STATION_EXCLUDED', { reason: 'excluded', values: [rawStation] });
    if (f.operatorCredit === false && eq.source.stationSource === 'operator') return fail('STATION_EXCLUDED', { reason: 'operator', values: [rawStation] });
  }

  // 7–8. Required custom fields and key dimensions present; the entity known.
  for (const cf of cc.customFields) if (cf.required && v['custom.' + cf.id] === undefined && (!cf.appliesWhen || cf.appliesWhen(eq))) return fail('FIELD_MISSING', { field: 'custom.' + cf.id });
  const dimValue = (d: string): Scalar | undefined => (d === 'entity' ? v[cc.entityOf] : v[d]);
  const countryBased = (d: string) => (d === 'entity' ? cc.entityIsCountry : COUNTRY_FIELDS.has(d));
  for (const d of board.keyDims) if (dimValue(d) === undefined && !countryBased(d)) return fail('FIELD_MISSING', { field: d === 'entity' ? cc.entityOf : d });
  for (const d of board.keyDims) if (dimValue(d) === undefined) return fail('ENTITY_UNKNOWN', { field: d === 'entity' ? cc.entityOf : d });

  // 9. Conditions.
  for (const f of filters) if (f.where && !f.where(eq)) return f.whereSource ? fail('FILTER_NOT_MET', { predicate: f.whereSource }) : fail('FILTER_NOT_MET');

  // 10. Valid set.
  if (cc.validSet && !cc.validSet.test(v)) return fail('ENTITY_NOT_IN_SET');

  const dims: Record<string, Scalar> = { entity: v[cc.entityOf] as Scalar };
  for (const d of [...board.keyDims, ...board.breakdown, ...board.extraDims]) {
    const x = dimValue(d);
    if (x !== undefined) dims[d] = x;
  }
  const key = board.keyDims.map((d) => encodeURIComponent(String(dimValue(d)))).join('|');
  const { points, multiplierLabel } = cc.pointsOf(eq);
  const credit: CandidateCredit = { board: board.id, key, qsoAt: t, fingerprint: eq.fingerprint, call: eq.source.qso.workedCallsign, points, dims };
  if (multiplierLabel !== undefined) credit.multiplierLabel = multiplierLabel;
  if (board.aggregate.kind === 'best') credit.bucket = board.aggregate.per.map((d) => encodeURIComponent(String(dimValue(d === 'day' ? 'date' : d)))).join('|');
  return { board: board.id, ok: true, credit };
}
