/**
 * compileContest (research R2): turns a validated rules document into closures over the fixed
 * operator table (no eval), works out which fields the contest needs, and resolves reference
 * data. Compiled contests are cached by the caller using `cacheKey`.
 */
import { letterValue } from '../points/letter-values.js';
import { listMember, makeOperatorEnv, OPERATORS } from '../registry/operators.js';
import { DEFAULT_DIMENSIONS } from '../registry/dimensions.js';
import { COUNTRY_FIELDS, CUSTOM_PREFIX, FIELDS } from '../registry/fields.js';
import type { DimensionDescriptor, OperatorEnv } from '../registry/registry.js';
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { contentKey, quickHash } from '../schema/hash.js';
import { ENGINE_VERSION } from '../version.js';
import {
  isFirstOf,
  type Aggregate,
  type Bonus,
  type ContactFilterOverride,
  type Contest,
  type EntitySpec,
  type Leaderboard,
  type Points,
  type Predicate,
  type Scalar,
  type ValidSet,
} from '../schema/types.js';
import type { EnrichedQso, EntrantContext, Epoch, RefData } from '../types.js';

export type QsoTest = (eq: EnrichedQso) => boolean;
export type EntrantTest = (e: EntrantContext) => boolean;

export interface CompiledFilter {
  bands: ReadonlySet<string> | null;
  modes: ReadonlySet<string> | null;
  propExclude: ReadonlySet<string> | null;
  propOnly: ReadonlySet<string> | null;
  operatorCredit: boolean | null;
  excludeStations: ReadonlySet<string> | null;
  where: QsoTest | null;
  /** The document's condition, kept for explanations ("Doesn't meet: …"). */
  whereSource: Predicate | null;
  /** Position among the contest's compiled filters (indexes per-QSO verdict caches). */
  index: number;
}

export interface CompiledSegment {
  id: string;
  title: string;
  start: Epoch;
  end: Epoch;
  /** The segment's own uploads deadline, when it has one. */
  uploadsCloseAt?: Epoch;
  filter: CompiledFilter | null;
}

/**
 * One set of counting rules (011, ADR-0017): the contest's own, or a segment's with its overrides
 * applied. Indexed so per-QSO caches can hold one verdict per rule set.
 */
export interface CompiledRules {
  index: number;
  /** The segment whose rules these are; null for the contest's own. */
  segmentId: string | null;
  entity: EntitySpec;
  entityOf: string;
  entityIsCountry: boolean;
  validSet: CompiledValidSet | null;
  pointsOf(eq: EnrichedQso): { points: number; multiplierLabel?: string; secretRef?: string };
  /** The points setting these rules score with (023: explanations show a letter-value breakdown). */
  points: Points;
  countOncePer: string[];
  aggregate: Aggregate;
  bonuses: Bonus[];
  /** 016 (ADR-0022): the `eachValue` bonuses, by their index in `bonuses`, and the field each counts. */
  eachValue: ReadonlyArray<{ index: number; of: string }>;
}

/** How one board counts contacts under one rule set. */
export interface BoardRules {
  rules: CompiledRules;
  keyDims: string[];
  extraDims: string[];
  aggregate: Aggregate;
}

/** 011 (ADR-0018): Callsign Bingo, compiled. */
export interface CompiledBingo {
  size: number;
  freeCentre: boolean;
  diagonals: boolean;
  points: { square: number; line: number; fullHouse: number };
  /** Identifies the card definition: a change here (not a title change) gives different cards. */
  definitionKey: string;
}

export interface CompiledBoard {
  id: string;
  title: string;
  hidden: boolean;
  entrantTest: EntrantTest;
  filters: CompiledFilter[];
  keyDims: string[];
  breakdown: string[];
  aggregate: Aggregate;
  segment: CompiledSegment | null;
  /** Extra dimensions carried on credits for totals and bonuses (best-per buckets, count-of, × distinct, bonus per). */
  extraDims: string[];
  /** The rules this board counts with (a segment board: its segment's). */
  base: BoardRules;
  /** A `segments` board (011): the rules for each segment, by segment id. */
  bySegment: Record<string, BoardRules> | null;
}

export interface CompiledValidSet {
  test(values: EnrichedQso['values']): boolean;
  /** Number of members, for progress ("34 of 73"), or null when unbounded. */
  size: number | null;
  /** The members themselves, when enumerable (needed for completion bonuses). */
  members: ReadonlySet<Scalar> | null;
}

export interface CompiledCustomField {
  id: string;
  required: boolean;
  appliesWhen: QsoTest | null;
  /** Allowed values; a value outside the set is treated as missing. */
  members: ReadonlySet<Scalar> | null;
}

export interface CompiledContest {
  contest: Contest;
  ref: RefData;
  cacheKey: string;
  membershipAt: 'qso' | 'now';
  period: { start: Epoch; end: Epoch; uploadsCloseAt: Epoch };
  segments: CompiledSegment[];
  segmentAt(t: Epoch): string | undefined;
  dimensions: Record<string, DimensionDescriptor>;
  entityOf: string;
  /** True when the entity comes from the country lookup (unknown call → ENTITY_UNKNOWN). */
  entityIsCountry: boolean;
  validSet: CompiledValidSet | null;
  entryTest: EntrantTest;
  pointsOf(eq: EnrichedQso): { points: number; multiplierLabel?: string; secretRef?: string };
  boards: CompiledBoard[];
  bonuses: Bonus[];
  /** The contest's own counting rules (011). */
  rules: CompiledRules;
  /** Segments with their own counting rules (011, ADR-0017), by segment id. */
  segmentRules: Record<string, CompiledRules>;
  /** Callsign Bingo (011, ADR-0018), when the contest has a card. */
  bingo: CompiledBingo | null;
  /** 016: whether any rule set has an `eachValue` bonus (so mapQso emits bonus credits). */
  hasEachValue: boolean;
  customFields: CompiledCustomField[];
  /** Reference data versions every result states (FR-032). */
  versions: { country: string; lists: Record<string, string> };
  /** Fields and dimensions enrichment must compute. */
  needs: string[];
}

export class RefDataError extends Error {
  override name = 'RefDataError';
}

const epoch = (iso: string) => {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) throw new Error(`Invalid time "${iso}"`);
  return Math.floor(ms / 1000);
};

/** No ITU prefix starts with Q or 0; 1 covers 1A (Sovereign Military Order of Malta) and 1S. */
const PREFIX_INITIALS = [...'ABCDEFGHIJKLMNOPRSTUVWXYZ', ...'123456789'];

export function compileContest(contest: Contest, ref: RefData): CompiledContest {
  const policy = contest.referenceData;
  if (policy?.countryFile === 'pinned' && policy.countryFileVersion && policy.countryFileVersion !== ref.countryVersion)
    throw new RefDataError(`This contest is pinned to country file ${policy.countryFileVersion}, but ${ref.countryVersion} was supplied`);
  const needs = new Set<string>();
  const dimensions: Record<string, DimensionDescriptor> = { ...DEFAULT_DIMENSIONS };
  for (const [name, d] of Object.entries(contest.dimensions ?? {})) {
    const builtIn = Object.hasOwn(DEFAULT_DIMENSIONS, name) ? DEFAULT_DIMENSIONS[name] : undefined;
    // An overridden classification keeps its English label; a new one is labelled from its name ("powerBand" → "power band").
    const label = builtIn?.label ?? name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
    dimensions[name] = isFirstOf(d)
      ? { kind: 'dimension', name, label, of: d.firstOf[0]!, map: {}, else: '', firstOf: d.firstOf }
      : { kind: 'dimension', name, label, of: d.of ?? builtIn?.of ?? 'mode', map: d.map, else: d.else };
  }
  const customIds = new Set((contest.customFields ?? []).map((c) => c.id));
  const membershipAt = contest.entry.membershipAt ?? 'qso';
  const env = makeOperatorEnv(ref, membershipAt);

  const need = (name: string): void => {
    if (name === 'entity') return need(contest.entity.of);
    if (needs.has(name)) return;
    const dim = Object.hasOwn(dimensions, name) ? dimensions[name] : undefined;
    if (dim) {
      needs.add(name);
      if (dim.firstOf) for (const member of dim.firstOf) need(member);
      else need(dim.of);
      return;
    }
    if (name.startsWith(CUSTOM_PREFIX)) {
      if (!customIds.has(name.slice(CUSTOM_PREFIX.length))) throw new Error(`Unknown custom field "${name}"`);
      needs.add(name);
      return;
    }
    if (!Object.hasOwn(FIELDS, name)) throw new Error(`Unknown field "${name}"`);
    needs.add(name);
    if (name === 'prefixInitial') need('prefix');
    if (name === 'isMember') need('baseCall');
  };

  const compileWhere = (p: Predicate): QsoTest => compilePredicate(p, env, need);

  let filterCount = 0;
  const compileFilter = (f: ContactFilterOverride | undefined): CompiledFilter | null => {
    if (!f) return null;
    const set = (xs: string[] | undefined) => (xs && xs.length ? new Set(xs.map((x) => x.toUpperCase())) : null);
    const bands = f.bands && f.bands !== 'all' ? new Set(f.bands.map((b) => b.toLowerCase())) : null;
    const modes = f.modes && f.modes !== 'all' ? new Set(f.modes.map((m) => m.toUpperCase())) : null;
    if (bands) need('band');
    if (modes) need('mode');
    const propExclude = set(f.propagation?.exclude);
    const propOnly = set(f.propagation?.only);
    if (propExclude || propOnly) need('propMode');
    const excludeStations = set(f.station?.excludeStations);
    if (f.station) {
      need('stationCall');
      need('stationSource');
    }
    return {
      bands,
      modes,
      propExclude,
      propOnly,
      operatorCredit: f.station ? f.station.operatorCredit : null,
      excludeStations,
      where: f.where ? compileWhere(f.where) : null,
      whereSource: f.where ?? null,
      index: filterCount++,
    };
  };

  const segments: CompiledSegment[] = (contest.period.segments ?? []).map((s) => ({
    id: s.id,
    title: s.title,
    start: epoch(s.start),
    end: epoch(s.end),
    ...(s.uploadsCloseAt ? { uploadsCloseAt: epoch(s.uploadsCloseAt) } : {}),
    filter: compileFilter(s.contacts),
  }));
  const segmentAt = (t: Epoch) => segments.find((s) => s.start <= t && t < s.end)?.id;

  // Entity, valid set and points: the contest's own rules, then each segment's (011, ADR-0017).
  let rulesCount = 0;
  const compileRules = (
    segmentId: string | null,
    entity: EntitySpec,
    countOncePer: string[],
    points: Points,
    aggregate: Aggregate,
    bonuses: Bonus[],
  ): CompiledRules => {
    const entityOf = entity.of;
    need(entityOf);
    const validSet = entity.validSet ? compileValidSet(entity.validSet, entityOf, ref, need) : null;
    // Points and multipliers (computed per QSO in map, research R4).
    const value = points.value;
    if (typeof value !== 'number') need(value.fn === 'letterValues' ? value.of : 'distanceKm');
    // 023 (ADR-0024): a secret rule (tagged by withSecrets) scores like any other but is named neutrally.
    const multipliers = (points.multipliers ?? []).map((m) => ({ test: compileWhere(m.when), times: m.times, label: m.label, secret: m.secret }));
    const nameOf = (m: (typeof multipliers)[number]) => (m.secret ? `secret bonus ×${m.times}` : m.label);
    const refOf = (hits: typeof multipliers) =>
      hits
        .filter((m) => m.secret)
        .map((m) => `${m.secret!.scope}#${m.secret!.index}`)
        .join(',');
    const stack = points.stack === true;
    const pointsOf = (eq: EnrichedQso): { points: number; multiplierLabel?: string; secretRef?: string } => {
      let base: number;
      if (typeof value === 'number') base = value;
      else if (value.fn === 'letterValues') {
        // 023 (ADR-0023): the letters of the callsign, each worth its value in the table.
        const call = eq.values[value.of];
        if (typeof call !== 'string') return { points: 0 };
        base = letterValue(call, value).total;
      } else {
        const km = eq.values.distanceKm;
        if (typeof km !== 'number') return { points: 0 };
        base = value.fn === 'distanceKm' ? km : Math.floor(km / value.km);
      }
      const hits = multipliers.filter((m) => m.test(eq));
      if (hits.length === 0) return { points: base };
      if (stack) {
        const label = hits.map(nameOf).join(' + ');
        const ref = refOf(hits);
        return {
          points: hits.reduce((p, m) => p * m.times, base),
          multiplierLabel: label[0]!.toUpperCase() + label.slice(1),
          ...(ref ? { secretRef: ref } : {}),
        };
      }
      // The first of the largest wins; public rules come first, so a tie never points at a secret.
      const best = hits.reduce((a, b) => (b.times > a.times ? b : a));
      return best.secret
        ? { points: base * best.times, multiplierLabel: `Secret bonus ×${best.times}`, secretRef: refOf([best]) }
        : { points: base * best.times, multiplierLabel: best.label };
    };
    for (const b of bonuses) if (b.kind === 'workedList' && !ref.lists[b.list]) throw new RefDataError(`List "${b.list}" is not loaded`);
    const eachValue = bonuses.flatMap((b, index) => (b.kind === 'eachValue' ? [{ index, of: b.of }] : []));
    for (const e of eachValue) need(e.of);
    return {
      index: rulesCount++,
      segmentId,
      entity,
      entityOf,
      entityIsCountry: COUNTRY_FIELDS.has(entityOf),
      validSet,
      pointsOf,
      points,
      countOncePer,
      aggregate,
      bonuses,
      eachValue,
    };
  };
  const rules = compileRules(null, contest.entity, contest.countOncePer, contest.points, contest.aggregate, contest.bonuses ?? []);
  const segmentRules: Record<string, CompiledRules> = {};
  for (const s of contest.period.segments ?? [])
    if (s.rules)
      segmentRules[s.id] = compileRules(
        s.id,
        s.rules.entity ?? contest.entity,
        s.rules.countOncePer ?? contest.countOncePer,
        s.rules.points ?? contest.points,
        s.rules.aggregate ?? withinPeriod(contest.aggregate),
        s.rules.bonuses ?? (contest.bonuses ?? []).filter((b) => b.kind !== 'firstToComplete'),
      );
  if (Object.keys(segmentRules).length) need('segment');
  const { entityOf, entityIsCountry, validSet, pointsOf } = rules;

  // Callsign Bingo (011, ADR-0018): the card is drawn from the valid set, which must be enumerable and big enough.
  let bingo: CompiledBingo | null = null;
  if (contest.bingo) {
    const b = contest.bingo;
    const needed = b.size * b.size - (b.freeCentre ? 1 : 0);
    if (!validSet?.members)
      throw new RefDataError('A Bingo card needs an enumerable entity.validSet (a list, a country-file filter, prefix initials or values).');
    if (validSet.members.size < needed)
      throw new RefDataError(
        `BINGO_SET_TOO_SMALL: a ${b.size}×${b.size} card needs ${needed} targets, but the set has ${validSet.members.size} (${needed - validSet.members.size} short).`,
      );
    bingo = bingoDefinition(contest);
  }

  // Custom fields (FR-026): values outside their set count as missing; required ones are checked in map.
  const customFields: CompiledCustomField[] = (contest.customFields ?? []).map((cf) => {
    if (cf.required) need(CUSTOM_PREFIX + cf.id);
    const vs = compileValidSet(cf.validSet, CUSTOM_PREFIX + cf.id, ref, need);
    return { id: cf.id, required: cf.required, appliesWhen: cf.appliesWhen ? compileWhere(cf.appliesWhen) : null, members: vs.members };
  });

  const top = compileFilter(contest.contacts)!;
  const entryTest = contest.entry.entrants === 'anyone' ? () => true : compileEntrantPredicate(contest.entry.entrants, ref);

  const boards = contest.leaderboards.map((lb) => compileBoard(lb, contest, top, segments, rules, segmentRules, compileFilter, need, ref));
  if (boards.some((b) => b.segment || b.bySegment)) need('segment');

  const listVersions = Object.values(ref.lists)
    .map((l) => `${l.name}@${l.version}`)
    .sort()
    .join(',');
  return {
    contest,
    ref,
    cacheKey: `engine@${ENGINE_VERSION}|${contentKey(contest)}|cty@${ref.countryVersion}|${listVersions}`,
    membershipAt,
    period: { start: epoch(contest.period.start), end: epoch(contest.period.end), uploadsCloseAt: epoch(contest.period.uploadsCloseAt) },
    segments,
    segmentAt,
    dimensions,
    entityOf,
    entityIsCountry,
    validSet,
    entryTest,
    pointsOf,
    boards,
    bonuses: contest.bonuses ?? [],
    rules,
    segmentRules,
    bingo,
    hasEachValue: rules.eachValue.length > 0 || Object.values(segmentRules).some((r) => r.eachValue.length > 0),
    customFields,
    versions: {
      country: ref.countryVersion,
      lists: Object.fromEntries(
        Object.values(ref.lists)
          .map((l) => [l.name, l.version])
          .sort(([a], [b]) => (a! < b! ? -1 : 1)),
      ),
    },
    needs: [...needs].sort(),
  };
}

/**
 * A Bingo contest's card definition (011, ADR-0018), from the document alone: no reference data,
 * so the Worker can draw a card without compiling the contest. The definition key covers what
 * shapes a card (the `bingo` block and the entity), so a title or text change keeps every card.
 */
export function bingoDefinition(contest: Contest): CompiledBingo {
  const b = contest.bingo;
  if (!b) throw new Error(`Contest ${contest.id} has no Bingo card.`);
  return {
    size: b.size,
    freeCentre: b.freeCentre === true,
    diagonals: b.diagonals !== false,
    points: { square: b.points.square ?? 0, line: b.points.line, fullHouse: b.points.fullHouse },
    definitionKey: quickHash(canonicalJson({ bingo: b, entity: contest.entity })),
  };
}

/**
 * The aggregate a single period reduces with: `segments` and `bingo` combine or replace whole
 * totals, so a period that would inherit one of them sums its points instead (011).
 */
function withinPeriod(a: Aggregate): Aggregate {
  return a.kind === 'segments' || a.kind === 'bingo' ? { kind: 'sum' } : a;
}

// As a credit dimension, "day" means the calendar date (contract: "day (= date)"), not the day of the month.
const asKey = (d: string) => (d === 'day' ? 'date' : d);

/** Dimensions credits must carry for an aggregate's totals and bonuses (best-per buckets, count-of, × distinct, bonus per). */
function extraDimsOf(aggregate: Aggregate, bonuses: Bonus[]): string[] {
  const a = aggregate;
  return [
    ...(a.kind === 'best' ? a.per : []),
    ...(a.kind === 'count' ? [a.of] : []),
    ...((a.kind === 'sum' || a.kind === 'best' || a.kind === 'count') && a.times ? [a.times.distinct] : []),
    ...((a.kind === 'sum' || a.kind === 'best') && a.groupMultiplier ? a.groupMultiplier.per : []),
    ...bonuses.flatMap((b) => ('per' in b && b.per ? [b.per] : [])),
  ]
    .map(asKey)
    .filter((d, i, all) => all.indexOf(d) === i);
}

function compileBoard(
  lb: Leaderboard,
  contest: Contest,
  top: CompiledFilter,
  segments: CompiledSegment[],
  rules: CompiledRules,
  segmentRules: Record<string, CompiledRules>,
  compileFilter: (f: ContactFilterOverride | undefined) => CompiledFilter | null,
  need: (name: string) => void,
  ref: RefData,
): CompiledBoard {
  const breakdown = (lb.breakdown ?? []).map(asKey);
  for (const d of breakdown) need(d);
  const segment = lb.segment ? (segments.find((s) => s.id === lb.segment) ?? null) : null;
  if (lb.segment && !segment) throw new Error(`Leaderboard "${lb.id}" refers to unknown segment "${lb.segment}"`);

  // A leaderboard's own countOncePer and aggregate beat its segment's (011 precedence).
  const boardRules = (r: CompiledRules, extraKeyDims: string[] = []): BoardRules => {
    const aggregate =
      lb.aggregate && lb.aggregate.kind !== 'segments' ? lb.aggregate : r.aggregate.kind === 'segments' ? withinPeriod(r.aggregate) : r.aggregate;
    const keyDims = [...extraKeyDims, ...(lb.countOncePer ?? r.countOncePer).map(asKey)];
    const extraDims = extraDimsOf(aggregate, r.bonuses);
    for (const d of [...keyDims, ...extraDims]) need(d);
    return { rules: r, keyDims, extraDims, aggregate };
  };
  const own = (lb.aggregate ?? contest.aggregate).kind === 'segments' && !lb.segment;
  let base: BoardRules;
  let bySegment: Record<string, BoardRules> | null = null;
  if (segment) base = boardRules(segmentRules[segment.id] ?? rules);
  else if (own) {
    bySegment = Object.fromEntries(segments.map((s) => [s.id, boardRules(segmentRules[s.id] ?? rules, ['segment'])]));
    const inner = boardRules(rules, ['segment']);
    base = { ...inner, aggregate: lb.aggregate ?? contest.aggregate };
  } else base = boardRules(rules);

  const ownFilter = compileFilter(lb.contacts);
  return {
    id: lb.id,
    title: lb.title,
    hidden: lb.hidden === true,
    entrantTest: lb.entrants ? compileEntrantPredicate(lb.entrants, ref) : () => true,
    filters: ownFilter ? [top, ownFilter] : [top],
    keyDims: base.keyDims,
    breakdown,
    aggregate: base.aggregate,
    segment,
    extraDims: base.extraDims,
    base,
    bySegment,
  };
}

/** Compiles a QSO predicate into a closure, registering every field it reads. */
export function compilePredicate(p: Predicate, env: OperatorEnv, need: (name: string) => void): QsoTest {
  if ('all' in p && Array.isArray(p.all)) {
    const parts = (p.all as Predicate[]).map((x) => compilePredicate(x, env, need));
    return (eq) => parts.every((t) => t(eq));
  }
  if ('any' in p && Array.isArray(p.any)) {
    const parts = (p.any as Predicate[]).map((x) => compilePredicate(x, env, need));
    return (eq) => parts.some((t) => t(eq));
  }
  if ('not' in p && typeof p.not === 'object' && p.not !== null && !Array.isArray(p.not)) {
    const inner = compilePredicate(p.not as Predicate, env, need);
    return (eq) => !inner(eq);
  }
  const tests: QsoTest[] = [];
  for (const [fieldName, condition] of Object.entries(p as Record<string, Record<string, unknown>>)) {
    need(fieldName);
    for (const [opName, operand] of Object.entries(condition)) {
      const op = Object.hasOwn(OPERATORS, opName) ? OPERATORS[opName] : undefined;
      if (!op) throw new Error(`Unknown operator "${opName}"`);
      const t = op.compile(operand, env);
      tests.push((eq) => t(eq.values[fieldName], eq.qsoAt));
    }
  }
  return (eq) => tests.every((t) => t(eq));
}

/** Entrant predicates read entrant fields; list membership is current (or the entrant's own lists). */
export function compileEntrantPredicate(p: Predicate, ref: RefData): EntrantTest {
  if ('all' in p && Array.isArray(p.all)) {
    const parts = (p.all as Predicate[]).map((x) => compileEntrantPredicate(x, ref));
    return (e) => parts.every((t) => t(e));
  }
  if ('any' in p && Array.isArray(p.any)) {
    const parts = (p.any as Predicate[]).map((x) => compileEntrantPredicate(x, ref));
    return (e) => parts.some((t) => t(e));
  }
  if ('not' in p && typeof p.not === 'object' && p.not !== null && !Array.isArray(p.not)) {
    const inner = compileEntrantPredicate(p.not as Predicate, ref);
    return (e) => !inner(e);
  }
  const tests: EntrantTest[] = [];
  for (const [fieldName, condition] of Object.entries(p as Record<string, Record<string, unknown>>)) {
    const get = (e: EntrantContext): Scalar | undefined =>
      fieldName === 'callsign'
        ? e.callsign
        : fieldName === 'group'
          ? (e.group ?? undefined)
          : fieldName.startsWith('declaration.')
            ? e.declarations[fieldName.slice(12)]
            : undefined;
    for (const [opName, operand] of Object.entries(condition)) {
      if (opName === 'inList' || opName === 'notInList') {
        const name = operand as string;
        const member = (e: EntrantContext) => e.lists.includes(name) || (typeof get(e) === 'string' && listMember(ref.lists[name], get(e) as string, 0, 'now'));
        tests.push(opName === 'inList' ? member : (e) => !member(e));
        continue;
      }
      const op = Object.hasOwn(OPERATORS, opName) ? OPERATORS[opName] : undefined;
      if (!op) throw new Error(`Unknown operator "${opName}"`);
      const t = op.compile(operand, makeOperatorEnv(ref, 'now'));
      tests.push((e) => t(get(e), 0));
    }
  }
  return (e) => tests.every((t) => t(e));
}

export function compileValidSet(vs: ValidSet, entityOf: string, ref: RefData, need: (name: string) => void): CompiledValidSet {
  if ('countryFile' in vs) {
    const conts =
      vs.countryFile.continent === undefined ? null : new Set(Array.isArray(vs.countryFile.continent) ? vs.countryFile.continent : [vs.countryFile.continent]);
    const includeWae = vs.countryFile.includeWaeOnly !== false;
    need('continent');
    need('waeOnly');
    const size = ref.countryTable.entities.filter((e) => (!conts || conts.has(e.continent)) && (includeWae || !e.waeOnly)).length;
    // Membership uses the QSO's continent after overrides (decision D9), not the entity header's.
    const members = new Set<Scalar>(
      ref.countryTable.entities.filter((e) => (!conts || conts.has(e.continent)) && (includeWae || !e.waeOnly)).map((e) => e.primaryPrefix),
    );
    return { size, members, test: (v) => (!conts || conts.has(v.continent as string)) && (includeWae || v.waeOnly !== true) };
  }
  let members: Set<Scalar>;
  if ('list' in vs) {
    const list = ref.lists[vs.list];
    if (!list) throw new RefDataError(`List "${vs.list}" is not loaded`);
    members = new Set(list.entries.filter((e) => e.validTo === undefined).map((e) => e.value));
  } else if ('builtin' in vs) members = new Set(PREFIX_INITIALS);
  else if ('values' in vs) members = new Set(vs.values.map((x) => (typeof x === 'string' ? x.toUpperCase() : x)));
  else {
    const fields = new Set(vs.maidenhead.fields.map((f) => f.toUpperCase()));
    const perField = vs.maidenhead.level === 2 ? 1 : vs.maidenhead.level === 4 ? 100 : 100 * 576;
    return { size: fields.size * perField, members: null, test: (v) => typeof v[entityOf] === 'string' && fields.has((v[entityOf] as string).slice(0, 2)) };
  }
  return { size: members.size, members, test: (v) => v[entityOf] !== undefined && members.has(v[entityOf] as Scalar) };
}
