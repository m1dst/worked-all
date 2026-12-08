/**
 * mapQso / evaluateQso (research R2–R3): decides, per leaderboard, whether one QSO earns a
 * candidate credit, under which key and for how many points, or why not. Uses only the QSO, the
 * compiled rules, reference data and the entrant: the incremental unit (FR-040).
 * Checks run in the precedence order of contracts/explanations.md.
 */
import { baseCallsign } from '@sdarc/radio-kit/ham';
import type { BoardRules, CompiledBoard, CompiledContest, CompiledFilter } from '../compile/compile.js';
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
      /** Which rule failed: entry vs board (eligibility), excluded vs only (propagation), excluded vs operator (station), segment (period), no-card (Bingo, 011). */
      reason?: 'entry' | 'board' | 'excluded' | 'only' | 'operator' | 'segment' | 'segment-uploads-closed' | 'no-card';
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
  const shared = sharedChecks(cc, eq);
  return cc.boards.map((b) => evaluateBoard(cc, b, eq, entrant, shared));
}

export function mapQso(cc: CompiledContest, eq: EnrichedQso, entrant: EntrantContext): CandidateCredit[] {
  const shared = sharedChecks(cc, eq);
  shared.quiet = true;
  const out: CandidateCredit[] = [];
  for (const b of cc.boards) {
    const r = evaluateBoard(cc, b, eq, entrant, shared);
    if (r.ok) out.push(r.credit);
    if (cc.hasEachValue) pushBonusCredits(cc, b, eq, entrant, shared, out);
  }
  return out;
}

/** 016 (ADR-0022): the bonus credits one QSO earns, on every board (explanations use them). */
export function bonusCredits(cc: CompiledContest, eq: EnrichedQso, entrant: EntrantContext): CandidateCredit[] {
  const out: CandidateCredit[] = [];
  if (!cc.hasEachValue) return out;
  const shared = sharedChecks(cc, eq);
  shared.quiet = true;
  for (const b of cc.boards) pushBonusCredits(cc, b, eq, entrant, shared, out);
  return out;
}

/**
 * 016 (ADR-0022): one bonus credit per `eachValue` bonus with a value, for a contact that meets the
 * contact rules (eligibility, period, bands, modes, propagation, station, required custom fields
 * and conditions). The entity, `countOncePer` and the valid set aren't required: an activating
 * contact needn't collect anything. Keyed "#<index>|<value>", which no ordinary key can be.
 */
function pushBonusCredits(cc: CompiledContest, board: CompiledBoard, eq: EnrichedQso, entrant: EntrantContext, shared: Shared, out: CandidateCredit[]): void {
  if (contactChecks(cc, board, eq, entrant, shared)) return;
  const r = shared.rules!;
  if (r.rules.eachValue.length === 0) return;
  if (firstFailure(shared, shared.filters!, 'where', eq)) return;
  const v = eq.values;
  for (const e of r.rules.eachValue) {
    const value = v[e.of];
    if (value === undefined) continue;
    out.push({
      board: board.id,
      key: `#${e.index}|${encodeURIComponent(String(value))}`,
      qsoAt: eq.qsoAt,
      fingerprint: eq.fingerprint,
      call: eq.source.qso.workedCallsign,
      points: 0,
      dims: { [e.of]: value },
    });
  }
}

type Fail = Extract<BoardEvaluation, { ok: false }>;
type Detail = Omit<Fail, 'board' | 'ok' | 'code'> & { code: Fail['code'] };

/** One compiled filter's verdict on one QSO, per check; each computed at most once (the same filter is shared by many boards). */
interface FilterVerdict {
  band?: Detail | null;
  mode?: Detail | null;
  prop?: Detail | null;
  station?: Detail | null;
  where?: Detail | null;
}

/**
 * Checks that don't depend on the board, computed lazily once per QSO and reused by every board
 * (research R11: a contest with many boards, such as Members 2022 with 17, would otherwise repeat
 * them). Results are identical; only repeated work is avoided.
 */
interface Shared {
  entryOk?: boolean;
  /** The segment the contact falls in, if any. */
  segId: string | undefined;
  segFilter: CompiledFilter | null;
  /** The contact arrived after its segment's uploads closed (007 research R3). */
  segClosed: boolean;
  verdicts: Array<FilterVerdict | undefined>;
  customFail?: Detail | null;
  /** Per rule set (011): the valid-set verdict and the points. */
  validSetOk: Array<boolean | undefined>;
  points: Array<{ points: number; multiplierLabel?: string; secretRef?: string } | undefined>;
  /** mapQso only needs to know a board failed, not why: skip building failure details. */
  quiet?: boolean;
  /** Set by contactChecks for the board just checked: its rules and filters (no allocation per board). */
  rules?: BoardRules;
  filters?: readonly CompiledFilter[];
}

function sharedChecks(cc: CompiledContest, eq: EnrichedQso): Shared {
  const segId = cc.segments.length ? cc.segmentAt(eq.qsoAt) : undefined;
  const seg = segId ? cc.segments.find((s) => s.id === segId) : undefined;
  const received = eq.source.receivedAt;
  const segClosed = seg?.uploadsCloseAt !== undefined && received !== undefined && received >= seg.uploadsCloseAt;
  return { segId, segFilter: seg?.filter ?? null, segClosed, verdicts: [], validSetOk: [], points: [] };
}

function verdict(shared: Shared, f: CompiledFilter): FilterVerdict {
  return (shared.verdicts[f.index] ??= {});
}

function bandCheck(f: CompiledFilter, eq: EnrichedQso): Detail | null {
  return f.bands && !f.bands.has(eq.source.qso.band) ? { code: 'BAND_EXCLUDED', values: [...f.bands] } : null;
}
function modeCheck(f: CompiledFilter, eq: EnrichedQso): Detail | null {
  return f.modes && !f.modes.has(eq.source.qso.mode) ? { code: 'MODE_EXCLUDED', values: [...f.modes] } : null;
}
function propCheck(f: CompiledFilter, eq: EnrichedQso): Detail | null {
  const prop = eq.source.qso.extra?.propMode;
  if (f.propExclude && prop !== undefined && f.propExclude.has(prop)) return { code: 'PROPAGATION_EXCLUDED', reason: 'excluded', values: [prop] };
  if (f.propOnly && (prop === undefined || !f.propOnly.has(prop))) return { code: 'PROPAGATION_EXCLUDED', reason: 'only', values: [...f.propOnly] };
  return null;
}
function stationCheck(f: CompiledFilter, eq: EnrichedQso): Detail | null {
  const rawStation = eq.source.qso.stationCallsign ?? eq.source.stationCall;
  if (f.excludeStations && (f.excludeStations.has(rawStation) || f.excludeStations.has(baseCallsign(rawStation) ?? rawStation)))
    return { code: 'STATION_EXCLUDED', reason: 'excluded', values: [rawStation] };
  if (f.operatorCredit === false && eq.source.stationSource === 'operator') return { code: 'STATION_EXCLUDED', reason: 'operator', values: [rawStation] };
  return null;
}
function whereCheck(f: CompiledFilter, eq: EnrichedQso): Detail | null {
  if (!f.where || f.where(eq)) return null;
  return f.whereSource ? { code: 'FILTER_NOT_MET', predicate: f.whereSource } : { code: 'FILTER_NOT_MET' };
}

const CHECKS = { band: bandCheck, mode: modeCheck, prop: propCheck, station: stationCheck, where: whereCheck } as const;
const HAS: Record<keyof typeof CHECKS, (f: CompiledFilter) => boolean> = {
  band: (f) => f.bands !== null,
  mode: (f) => f.modes !== null,
  prop: (f) => f.propExclude !== null || f.propOnly !== null,
  station: (f) => f.excludeStations !== null || f.operatorCredit === false,
  where: (f) => f.where !== null,
};

/** The first failing filter for one check, in filter order, using cached verdicts. */
function firstFailure(shared: Shared, filters: readonly CompiledFilter[], check: keyof typeof CHECKS, eq: EnrichedQso): Detail | null {
  for (const f of filters) {
    if (!HAS[check](f)) continue;
    const v = verdict(shared, f);
    const r = v[check] !== undefined ? v[check]! : (v[check] = CHECKS[check](f, eq));
    if (r) return r;
  }
  return null;
}

// Hot path (research R11): no closures are created per call. Build tools that keep function names
// (esbuild keepNames, on in tsx and by default in Wrangler) wrap every new function, which made
// per-board helper closures the dominant cost.
const QUIET_FAIL: Fail = Object.freeze({ board: '', ok: false, code: 'FILTER_NOT_MET' }) as Fail;

function failure(boardId: string, d: Detail, quiet?: boolean): Fail {
  return quiet ? QUIET_FAIL : { board: boardId, ok: false, ...d };
}

function failWith(boardId: string, quiet: boolean | undefined, d: Detail): Fail {
  return failure(boardId, d, quiet);
}

function dimValue(r: BoardRules, v: EnrichedQso['values'], d: string): Scalar | undefined {
  return d === 'entity' ? v[r.rules.entityOf] : v[d];
}

function countryBased(r: BoardRules, d: string): boolean {
  return d === 'entity' ? r.rules.entityIsCountry : COUNTRY_FIELDS.has(d);
}

/**
 * Checks 1–7 (eligibility, period, segment, bands, modes, propagation, station, required custom
 * fields): the contest's contact rules, before anything about what the contact collects. Leaves the
 * board's rules and filters in `shared` for the caller.
 */
function contactChecks(cc: CompiledContest, board: CompiledBoard, eq: EnrichedQso, entrant: EntrantContext, shared: Shared): Fail | null {
  const id = board.id;
  const quiet = shared.quiet;
  const v = eq.values;
  const t = eq.qsoAt;

  // 1. Entrant eligibility.
  if (!(shared.entryOk ??= cc.entryTest(entrant))) return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'ENTRANT_NOT_ELIGIBLE', reason: 'entry' });
  if (!board.entrantTest(entrant)) return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'ENTRANT_NOT_ELIGIBLE', reason: 'board' });

  // 2. Period (start inclusive, end exclusive), and the board's segment.
  if (t < cc.period.start || t >= cc.period.end) return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'OUTSIDE_PERIOD' });
  if (board.segment && (t < board.segment.start || t >= board.segment.end))
    return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'OUTSIDE_PERIOD', reason: 'segment' });
  if (shared.segClosed) return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'OUTSIDE_PERIOD', reason: 'segment-uploads-closed' });

  // The rules this board counts this contact with (011): a `segments` board uses the contact's segment's.
  let r: BoardRules = board.base;
  if (board.bySegment) {
    const s = shared.segId === undefined ? undefined : board.bySegment[shared.segId];
    if (!s) return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'OUTSIDE_PERIOD', reason: 'segment' });
    r = s;
  }

  const filters: readonly CompiledFilter[] = shared.segFilter ? board.filters.concat(shared.segFilter) : board.filters;
  shared.rules = r;
  shared.filters = filters;

  // 3–6. Bands, modes, propagation, station.
  const early =
    firstFailure(shared, filters, 'band', eq) ??
    firstFailure(shared, filters, 'mode', eq) ??
    firstFailure(shared, filters, 'prop', eq) ??
    firstFailure(shared, filters, 'station', eq);
  if (early) return failure(id, early, quiet);

  // 7. Required custom fields.
  if (shared.customFail === undefined) {
    shared.customFail = null;
    for (const cf of cc.customFields)
      if (cf.required && v['custom.' + cf.id] === undefined && (!cf.appliesWhen || cf.appliesWhen(eq))) {
        shared.customFail = { code: 'FIELD_MISSING', field: 'custom.' + cf.id };
        break;
      }
  }
  if (shared.customFail) return failure(id, shared.customFail, quiet);
  return null;
}

function evaluateBoard(cc: CompiledContest, board: CompiledBoard, eq: EnrichedQso, entrant: EntrantContext, shared: Shared): BoardEvaluation {
  const id = board.id;
  const quiet = shared.quiet;
  const v = eq.values;
  const t = eq.qsoAt;

  // 1–7. The contact rules.
  const pre = contactChecks(cc, board, eq, entrant, shared);
  if (pre) return pre;
  const r = shared.rules!;
  const filters = shared.filters!;

  // 8. Key dimensions present; the entity known.
  for (const d of r.keyDims)
    if (dimValue(r, v, d) === undefined && !countryBased(r, d))
      return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'FIELD_MISSING', field: d === 'entity' ? r.rules.entityOf : d });
  for (const d of r.keyDims)
    if (dimValue(r, v, d) === undefined)
      return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'ENTITY_UNKNOWN', field: d === 'entity' ? r.rules.entityOf : d });

  // 9. Conditions.
  const unmet = firstFailure(shared, filters, 'where', eq);
  if (unmet) return failure(id, unmet, quiet);

  // 10. Valid set, or for Callsign Bingo the entrant's card (011): a target on the card counts even
  // if a later reference-data update removed it from the set, so the card replaces the set check.
  if (cc.bingo) {
    const card = entrant.card;
    const target = v[r.rules.entityOf];
    if (!card || target === undefined || !card.includes(String(target)))
      return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'NOT_ON_CARD', ...(card ? {} : { reason: 'no-card' }) });
  } else {
    const ri = r.rules.index;
    if (!(shared.validSetOk[ri] ??= !r.rules.validSet || r.rules.validSet.test(v)))
      return quiet ? QUIET_FAIL : failWith(id, quiet, { code: 'ENTITY_NOT_IN_SET' });
  }

  const dims: Record<string, Scalar> = { entity: v[r.rules.entityOf] as Scalar };
  for (const list of [r.keyDims, board.breakdown, r.extraDims])
    for (const d of list) {
      const x = dimValue(r, v, d);
      if (x !== undefined) dims[d] = x;
    }
  let key = '';
  for (let i = 0; i < r.keyDims.length; i++) key += (i ? '|' : '') + encodeURIComponent(String(dimValue(r, v, r.keyDims[i]!)));
  const { points, multiplierLabel, secretRef } = (shared.points[r.rules.index] ??= r.rules.pointsOf(eq));
  const credit: CandidateCredit = { board: board.id, key, qsoAt: t, fingerprint: eq.fingerprint, call: eq.source.qso.workedCallsign, points, dims };
  if (multiplierLabel !== undefined) credit.multiplierLabel = multiplierLabel;
  if (secretRef !== undefined) credit.secretRef = secretRef;
  if (r.aggregate.kind === 'best') {
    let bucket = '';
    const per = r.aggregate.per;
    for (let i = 0; i < per.length; i++) bucket += (i ? '|' : '') + encodeURIComponent(String(dimValue(r, v, per[i] === 'day' ? 'date' : per[i]!)));
    credit.bucket = bucket;
  }
  return { board: board.id, ok: true, credit };
}
