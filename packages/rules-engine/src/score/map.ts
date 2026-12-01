/**
 * mapQso / evaluateQso (research R2–R3): decides, per leaderboard, whether one QSO earns a
 * candidate credit, under which key and for how many points, or why not. Uses only the QSO, the
 * compiled rules, reference data and the entrant: the incremental unit (FR-040).
 * Checks run in the precedence order of contracts/explanations.md.
 */
import { baseCallsign } from '@sdarc/radio-kit/ham';
import type { CompiledBoard, CompiledContest, CompiledFilter } from '../compile/compile.js';
import { COUNTRY_FIELDS } from '../registry/fields.js';
import type { Scalar } from '../schema/types.js';
import type { CandidateCredit, EnrichedQso, EntrantContext, ExplanationCode } from '../types.js';

export type BoardEvaluation =
  | { board: string; ok: true; credit: CandidateCredit }
  | { board: string; ok: false; code: Exclude<ExplanationCode, 'COUNTED' | 'ALREADY_CREDITED'>; field?: string };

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
  const fail = (code: Fail['code'], field?: string): Fail => (field === undefined ? { board: board.id, ok: false, code } : { board: board.id, ok: false, code, field });
  const v = eq.values;
  const t = eq.qsoAt;

  // 1. Entrant eligibility.
  if (!cc.entryTest(entrant) || !board.entrantTest(entrant)) return fail('ENTRANT_NOT_ELIGIBLE');

  // 2. Period (start inclusive, end exclusive), and the board's segment.
  if (t < cc.period.start || t >= cc.period.end) return fail('OUTSIDE_PERIOD');
  if (board.segment && (t < board.segment.start || t >= board.segment.end)) return fail('OUTSIDE_PERIOD');

  const segId = cc.segments.length ? cc.segmentAt(t) : undefined;
  const segFilter = segId ? cc.segments.find((s) => s.id === segId)?.filter : null;
  const filters: CompiledFilter[] = segFilter ? [...board.filters, segFilter] : board.filters;

  // 3–6. Bands, modes, propagation, station.
  for (const f of filters) if (f.bands && !f.bands.has(eq.source.qso.band)) return fail('BAND_EXCLUDED');
  for (const f of filters) if (f.modes && !f.modes.has(eq.source.qso.mode)) return fail('MODE_EXCLUDED');
  const prop = eq.source.qso.extra?.propMode;
  for (const f of filters) {
    if (f.propExclude && prop !== undefined && f.propExclude.has(prop)) return fail('PROPAGATION_EXCLUDED');
    if (f.propOnly && (prop === undefined || !f.propOnly.has(prop))) return fail('PROPAGATION_EXCLUDED');
  }
  const rawStation = eq.source.qso.stationCallsign ?? eq.source.stationCall;
  const stationBase = baseCallsign(rawStation) ?? rawStation;
  for (const f of filters) {
    if (f.excludeStations && (f.excludeStations.has(rawStation) || f.excludeStations.has(stationBase))) return fail('STATION_EXCLUDED');
    if (f.operatorCredit === false && eq.source.stationSource === 'operator') return fail('STATION_EXCLUDED');
  }

  // 7–8. Key dimensions present; the entity known.
  const dimValue = (d: string): Scalar | undefined => (d === 'entity' ? v[cc.entityOf] : v[d]);
  const countryBased = (d: string) => (d === 'entity' ? cc.entityIsCountry : COUNTRY_FIELDS.has(d));
  for (const d of board.keyDims) if (dimValue(d) === undefined && !countryBased(d)) return fail('FIELD_MISSING', d === 'entity' ? cc.entityOf : d);
  for (const d of board.keyDims) if (dimValue(d) === undefined) return fail('ENTITY_UNKNOWN', d === 'entity' ? cc.entityOf : d);

  // 9. Conditions.
  for (const f of filters) if (f.where && !f.where(eq)) return fail('FILTER_NOT_MET');

  // 10. Valid set.
  if (cc.validSet && !cc.validSet.test(v)) return fail('ENTITY_NOT_IN_SET');

  const dims: Record<string, Scalar> = { entity: v[cc.entityOf] as Scalar };
  for (const d of [...board.keyDims, ...board.breakdown]) {
    const x = dimValue(d);
    if (x !== undefined) dims[d] = x;
  }
  const key = board.keyDims.map((d) => encodeURIComponent(String(dimValue(d)))).join('|');
  const { points, multiplierLabel } = cc.pointsOf(eq);
  const credit: CandidateCredit = { board: board.id, key, qsoAt: t, fingerprint: eq.fingerprint, points, dims };
  if (multiplierLabel !== undefined) credit.multiplierLabel = multiplierLabel;
  return { board: board.id, ok: true, credit };
}
