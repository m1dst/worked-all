/**
 * Semantic validation (002 T031): predicates against the registry, and every cross-reference,
 * date rule and warning in contracts/rules-document.md. Every lookup is an own-property lookup,
 * so names such as "constructor" or "__proto__" are just unknown names (spec US2 AS4).
 */
import { fieldsOutsideSlot } from './slot.js';
import { checkLetterValues } from '../points/letter-values.js';
import { canonicalJson } from '@sdarc/radio-kit/ham';
import { DEFAULT_DIMENSIONS } from '../registry/dimensions.js';
import { CUSTOM_PREFIX, FIELDS } from '../registry/fields.js';
import { OPERATORS } from '../registry/operators.js';
import type { ValueType } from '../registry/registry.js';
import { LIMITS } from '../schema/spec.js';
import { didYouMean, isRecord, own, ptr, suggest, type Issues } from './issues.js';

export interface ValidateOptions {
  /** Names of the lists the installation has. When given, references to other lists are errors. */
  lists?: readonly string[];
}

const COMBINATORS = ['all', 'any', 'not'];
const ENTRANT_FIELDS: Record<string, ValueType> = { callsign: 'string', group: 'string' };

/** Decision D12 (ADR-0010): short-wave listener entry was withdrawn. */
export const SWL_REMOVED = 'Short-wave listener entry was withdrawn (decision D12).';

export class SemanticContext {
  readonly listRefs = new Set<string>();
  readonly dimensions: Set<string>;
  readonly customIds: Set<string>;
  readonly declarationIds: Set<string>;
  /** 016: `firstOf` dimensions, by name, with their member names. */
  readonly firstOf = new Map<string, unknown[]>();
  private deepReported = false;

  constructor(
    readonly doc: Record<string, unknown>,
    readonly issues: Issues,
    readonly options: ValidateOptions,
  ) {
    const dims = isRecord(doc.dimensions) ? Object.keys(doc.dimensions) : [];
    this.dimensions = new Set([...Object.keys(DEFAULT_DIMENSIONS), ...dims]);
    if (isRecord(doc.dimensions))
      for (const [name, d] of Object.entries(doc.dimensions)) if (isRecord(d) && Array.isArray(d.firstOf)) this.firstOf.set(name, d.firstOf);
    this.customIds = new Set(Array.isArray(doc.customFields) ? doc.customFields.flatMap((c) => (isRecord(c) && typeof c.id === 'string' ? [c.id] : [])) : []);
    const entry = isRecord(doc.entry) ? doc.entry : {};
    this.declarationIds = new Set(
      Array.isArray(entry.declarations) ? entry.declarations.flatMap((d) => (isRecord(d) && typeof d.id === 'string' ? [d.id] : [])) : [],
    );
  }

  /** Type of a QSO field, classification or custom field; undefined when unknown. */
  qsoFieldType(name: string, seen: ReadonlySet<string> = new Set()): ValueType | undefined {
    const f = own(FIELDS, name);
    if (f) return f.type;
    // 016: a firstOf dimension has its members' common type (a cycle or a mix is reported elsewhere).
    const members = this.firstOf.get(name);
    if (members) {
      if (seen.has(name)) return 'string';
      const types = new Set(members.map((m) => (typeof m === 'string' ? this.qsoFieldType(m, new Set([...seen, name])) : undefined)));
      return types.size === 1 ? ([...types][0] ?? 'string') : 'string';
    }
    if (this.dimensions.has(name)) return 'string';
    if (name.startsWith(CUSTOM_PREFIX) && this.customIds.has(name.slice(CUSTOM_PREFIX.length))) return 'string';
    return undefined;
  }

  entrantFieldType(name: string): ValueType | undefined {
    const t = own(ENTRANT_FIELDS, name);
    if (t) return t;
    if (name.startsWith('declaration.') && this.declarationIds.has(name.slice(12))) return 'string';
    return undefined;
  }

  qsoFieldNames(): string[] {
    return [...Object.keys(FIELDS), ...this.dimensions, ...[...this.customIds].map((c) => CUSTOM_PREFIX + c)];
  }

  checkList(name: string, path: string): void {
    this.listRefs.add(name);
    if (this.options.lists && !this.options.lists.includes(name)) {
      const s = suggest(name, this.options.lists);
      this.issues.error('UNKNOWN_LIST', path, `there is no list called "${name}"${didYouMean(s)}`, s);
    }
  }

  checkPredicate = (p: unknown, path: string, context: 'qso' | 'entrant', depth = 1): void => {
    if (depth > LIMITS.predicateDepth) {
      if (!this.deepReported) this.issues.error('PREDICATE_TOO_DEEP', path, `conditions may be nested at most ${LIMITS.predicateDepth} deep`);
      this.deepReported = true;
      return;
    }
    if (!isRecord(p)) return this.issues.error('WRONG_TYPE', path, 'a condition must be an object such as { "band": { "eq": "20m" } }');
    const keys = Object.keys(p);
    if (keys.length === 0) return this.issues.error('WRONG_TYPE', path, 'a condition must not be empty');
    const combinator = keys.find((k) => COMBINATORS.includes(k));
    if (combinator) {
      if (keys.length !== 1) return this.issues.error('WRONG_TYPE', path, `"${combinator}" must be the only key in its object`);
      const inner = p[combinator];
      if (combinator === 'not') return this.checkPredicate(inner, ptr(path, 'not'), context, depth + 1);
      if (!Array.isArray(inner) || inner.length === 0)
        return this.issues.error('WRONG_TYPE', ptr(path, combinator), `"${combinator}" must be a non-empty list of conditions`);
      inner.forEach((x, i) => this.checkPredicate(x, ptr(ptr(path, combinator), i), context, depth + 1));
      return;
    }
    for (const field of keys) {
      const fpath = ptr(path, field);
      if (context === 'entrant' && field === 'swl') {
        this.issues.error('ENTRY_SWL_REMOVED', fpath, `${SWL_REMOVED} Remove the \`swl\` condition.`);
        continue;
      }
      const type = context === 'qso' ? this.qsoFieldType(field) : this.entrantFieldType(field);
      if (type === undefined) {
        const names = context === 'qso' ? this.qsoFieldNames() : [...Object.keys(ENTRANT_FIELDS), ...[...this.declarationIds].map((d) => `declaration.${d}`)];
        const s = suggest(field, names);
        this.issues.error('UNKNOWN_FIELD', fpath, `"${field}" isn't a ${context === 'qso' ? 'field' : 'entrant field'} rules can use${didYouMean(s)}`, s);
        continue;
      }
      const cond = p[field];
      if (!isRecord(cond) || Object.keys(cond).length === 0) {
        this.issues.error('WRONG_TYPE', fpath, `the condition on "${field}" must be an object such as { "eq": … }`);
        continue;
      }
      for (const opName of Object.keys(cond)) {
        const opath = ptr(fpath, opName);
        const op = own(OPERATORS, opName);
        if (!op) {
          const s = suggest(opName, Object.keys(OPERATORS));
          this.issues.error('UNKNOWN_OPERATOR', opath, `"${opName}" isn't a comparison rules can use${didYouMean(s)}`, s);
          continue;
        }
        if (!op.accepts.includes(type)) {
          this.issues.error('BAD_OPERAND', opath, `"${opName}" can't be used with "${field}", which is ${type === 'boolean' ? 'true or false' : `a ${type}`}`);
          continue;
        }
        const problem = op.checkOperand(cond[opName], type);
        if (problem) {
          this.issues.error('BAD_OPERAND', opath, `the value for "${opName}" ${problem}`);
          continue;
        }
        if (opName === 'inList' || opName === 'notInList') this.checkList(cond[opName] as string, opath);
      }
    }
  };
}

const toTime = (v: unknown) => (typeof v === 'string' ? Date.parse(v) : NaN);

export function checkSemantics(ctx: SemanticContext): void {
  const { doc, issues } = ctx;
  const known = (d: string) => d === 'entity' || ctx.qsoFieldType(d) !== undefined;
  const checkDims = (list: unknown, path: string) => {
    if (!Array.isArray(list)) return;
    list.forEach((d, i) => {
      if (typeof d === 'string' && !known(d)) {
        const s = suggest(d, ['entity', ...ctx.qsoFieldNames()]);
        issues.error('UNKNOWN_DIMENSION', ptr(path, i), `"${d}" isn't a field or classification${didYouMean(s)}`, s);
      }
    });
  };
  const checkDim = (d: unknown, path: string) => {
    if (typeof d === 'string' && !known(d)) {
      const s = suggest(d, ['entity', ...ctx.qsoFieldNames()]);
      issues.error('UNKNOWN_DIMENSION', path, `"${d}" isn't a field or classification${didYouMean(s)}`, s);
    }
  };
  const checkAggregate = (a: unknown, path: string) => {
    if (!isRecord(a)) return;
    if (a.kind === 'best') checkDims(a.per, ptr(path, 'per'));
    if (a.kind === 'count') checkDim(a.of, ptr(path, 'of'));
    if (isRecord(a.times)) checkDim(a.times.distinct, ptr(ptr(path, 'times'), 'distinct'));
    if (isRecord(a.groupMultiplier)) checkDims(a.groupMultiplier.per, ptr(ptr(path, 'groupMultiplier'), 'per'));
  };
  const checkValidSet = (vs: unknown, path: string) => {
    if (isRecord(vs) && typeof vs.list === 'string') ctx.checkList(vs.list, ptr(path, 'list'));
  };

  // Period and segments.
  const period = isRecord(doc.period) ? doc.period : {};
  const start = toTime(period.start);
  const end = toTime(period.end);
  const close = toTime(period.uploadsCloseAt);
  if (end <= start) issues.error('DATE_ORDER', '/period/end', 'the end must be after the start');
  if (close < end) issues.error('DATE_ORDER', '/period/uploadsCloseAt', 'uploads must close at or after the end of the contest');
  const segIds = new Set<string>();
  if (Array.isArray(period.segments)) {
    const segs = period.segments.map((s, i) => ({
      i,
      s: isRecord(s) ? s : {},
      start: toTime(isRecord(s) ? s.start : undefined),
      end: toTime(isRecord(s) ? s.end : undefined),
    }));
    for (const { i, s, start: a, end: b } of segs) {
      const path = `/period/segments/${i}`;
      if (typeof s.id === 'string') {
        if (segIds.has(s.id)) issues.error('DUPLICATE_ID', `${path}/id`, `another period is already called "${s.id}"`);
        segIds.add(s.id);
      }
      if (b <= a) issues.error('DATE_ORDER', `${path}/end`, 'the end must be after the start');
      else if (a < start || b > end) issues.error('SEGMENT_OUTSIDE', path, 'this period must lie within the contest dates');
      // 007 research R3: a period's own upload deadline lies between its end and the contest's.
      if (s.uploadsCloseAt !== undefined) {
        const sc = toTime(s.uploadsCloseAt);
        if (Number.isFinite(sc) && Number.isFinite(b) && (sc < b || sc > close))
          issues.error('DATE_ORDER', `${path}/uploadsCloseAt`, "this period's uploads must close at or after its end, and no later than the contest's");
      }
    }
    const ordered = segs.filter((x) => Number.isFinite(x.start) && Number.isFinite(x.end)).sort((x, y) => x.start - y.start || x.i - y.i);
    for (let k = 1; k < ordered.length; k++) {
      const prev = ordered[k - 1]!;
      const cur = ordered[k]!;
      if (cur.start < prev.end) issues.error('SEGMENT_OVERLAP', `/period/segments/${cur.i}`, `this period overlaps period ${prev.i + 1}`);
      else if (cur.start > prev.end)
        issues.warn('SEGMENT_GAP', `/period/segments/${cur.i}`, `there is a gap before this period: contacts in the gap count only on whole-contest tables`);
    }
  }

  // 016 (ADR-0022): firstOf dimensions name known fields or dimensions, once each, without a cycle, of one type.
  for (const [name, members] of ctx.firstOf) {
    const path = `/dimensions/${name}/firstOf`;
    const seen = new Set<string>();
    members.forEach((m, i) => {
      if (typeof m !== 'string') return;
      if (seen.has(m)) issues.error('INVALID_VALUE', ptr(path, i), `"${m}" is listed twice`);
      seen.add(m);
      if (m === name || ctx.qsoFieldType(m) === undefined) {
        const s = m === name ? undefined : suggest(m, ctx.qsoFieldNames());
        issues.error(
          'UNKNOWN_FIELD',
          ptr(path, i),
          m === name ? `"${name}" can't be one of its own fields` : `"${m}" isn't a field rules can use${didYouMean(s)}`,
          s,
        );
      }
    });
    const reaches = (from: string, visiting: Set<string>): boolean => {
      for (const m of ctx.firstOf.get(from) ?? []) {
        if (typeof m !== 'string') continue;
        if (m === name) return true;
        if (!visiting.has(m) && ctx.firstOf.has(m) && reaches(m, new Set([...visiting, m]))) return true;
      }
      return false;
    };
    if (members.some((m) => typeof m === 'string' && m !== name && ctx.firstOf.has(m) && reaches(m, new Set([m]))))
      issues.error('INVALID_VALUE', path, `"${name}" refers back to itself through another dimension`);
    const types = new Set(
      members.flatMap((m) => (typeof m === 'string' && m !== name ? [ctx.qsoFieldType(m, new Set([name]))] : [])).filter((t) => t !== undefined),
    );
    if (types.size > 1) issues.error('TYPE_MISMATCH', path, `the fields of "${name}" must all be of one type (text, numbers or true/false), not a mix`);
  }

  // 016 (ADR-0022): an eachValue bonus counts values of a field or dimension, and only on totals it can join.
  const usesWholeTotals = (agg: unknown) => isRecord(agg) && (agg.kind === 'segments' || agg.kind === 'bingo');
  const wholeTotal =
    (isRecord(doc.aggregate) && usesWholeTotals(doc.aggregate) ? String(doc.aggregate.kind) : undefined) ??
    (Array.isArray(doc.leaderboards)
      ? doc.leaderboards
          .map((lb) => (isRecord(lb) && usesWholeTotals(lb.aggregate) && isRecord(lb.aggregate) ? String(lb.aggregate.kind) : undefined))
          .find(Boolean)
      : undefined) ??
    (isRecord(doc.bingo) ? 'bingo' : undefined);
  const checkEachValue = (b: Record<string, unknown>, path: string) => {
    if (b.kind !== 'eachValue') return;
    if (b.of === 'entity') issues.error('INVALID_VALUE', `${path}/of`, 'an "eachValue" bonus counts a field or dimension, not "entity"');
    else if (typeof b.of === 'string' && ctx.qsoFieldType(b.of) === undefined) {
      const s = suggest(b.of, ctx.qsoFieldNames());
      issues.error('UNKNOWN_DIMENSION', `${path}/of`, `"${b.of}" isn't a field or classification${didYouMean(s)}`, s);
    }
    if (wholeTotal) issues.error('INVALID_VALUE', path, `eachValue isn't available with the ${wholeTotal} aggregate`);
  };

  // Entity, credit dimensions, aggregate, points, bonuses, custom fields.
  const entity = isRecord(doc.entity) ? doc.entity : {};
  if (typeof entity.of === 'string' && ctx.qsoFieldType(entity.of) === undefined) {
    const s = suggest(entity.of, ctx.qsoFieldNames());
    issues.error('UNKNOWN_FIELD', '/entity/of', `"${entity.of}" isn't a field rules can collect${didYouMean(s)}`, s);
  }
  checkValidSet(entity.validSet, '/entity/validSet');
  checkDims(doc.countOncePer, '/countOncePer');
  if (Array.isArray(doc.countOncePer) && !doc.countOncePer.includes('entity'))
    issues.warn(
      'COUNT_ONCE_WITHOUT_ENTITY',
      '/countOncePer',
      `"countOncePer" doesn't include "entity", so working a new ${typeof entity.label === 'string' ? entity.label : 'thing'} won't earn a new credit on its own`,
    );
  checkAggregate(doc.aggregate, '/aggregate');
  if (isRecord(doc.points)) checkLetterValues(doc.points.value, '/points/value', issues);
  if (Array.isArray(doc.bonuses))
    doc.bonuses.forEach((b, i) => {
      if (!isRecord(b)) return;
      if (b.kind === 'completeSet' && !entity.validSet)
        issues.error('MISSING_VALID_SET', `/bonuses/${i}`, 'a "completeSet" bonus needs "entity.validSet" to know what the complete set is');
      if (b.kind === 'workedList' && typeof b.list === 'string') ctx.checkList(b.list, `/bonuses/${i}/list`);
      checkDim(b.per, `/bonuses/${i}/per`);
      checkEachValue(b, `/bonuses/${i}`);
    });
  if (Array.isArray(doc.customFields)) {
    const seen = new Set<string>();
    doc.customFields.forEach((c, i) => {
      if (!isRecord(c)) return;
      if (typeof c.id === 'string') {
        if (seen.has(c.id)) issues.error('DUPLICATE_ID', `/customFields/${i}/id`, `another custom field is already called "${c.id}"`);
        seen.add(c.id);
      }
      checkValidSet(c.validSet, `/customFields/${i}/validSet`);
    });
  }
  const entry = isRecord(doc.entry) ? doc.entry : {};
  if (Array.isArray(entry.declarations)) {
    const seen = new Set<string>();
    entry.declarations.forEach((d, i) => {
      if (isRecord(d) && typeof d.id === 'string') {
        if (seen.has(d.id)) issues.error('DUPLICATE_ID', `/entry/declarations/${i}/id`, `another declaration is already called "${d.id}"`);
        seen.add(d.id);
      }
    });
  }

  // 023 (ADR-0023): when only the best credits count, a multiplier must depend only on what the slot
  // fixes, or the engine's earliest-wins rule could hide it behind an earlier credit in the slot.
  const dimsDoc = isRecord(doc.dimensions) ? doc.dimensions : {};
  const checkSlot = (points: unknown, slot: unknown, aggregate: unknown, entityOf: unknown, path: string) => {
    if (!isRecord(points) || !Array.isArray(points.multipliers) || !Array.isArray(slot) || !isRecord(aggregate) || aggregate.kind !== 'best') return;
    points.multipliers.forEach((m, i) => {
      if (!isRecord(m)) return;
      const outside = fieldsOutsideSlot(m.when, slot as string[], typeof entityOf === 'string' ? entityOf : undefined, dimsDoc);
      if (outside.length)
        issues.warn(
          'MULTIPLIER_FIELD_OUTSIDE_SLOT',
          `${path}/multipliers/${i}/when`,
          `this multiplier depends on ${outside.map((f) => `"${f}"`).join(', ')}, which "countOncePer" doesn't fix; only the best credits count, and an earlier credit in the same slot could hide it (add the field, or the date and time, to countOncePer)`,
        );
    });
  };
  checkSlot(doc.points, doc.countOncePer, doc.aggregate, entity.of, '/points');

  // 023 (ADR-0023): callsign tiles show letter values, so they need a board scored by them.
  if (Array.isArray(doc.leaderboards))
    doc.leaderboards.forEach((lb, i) => {
      if (!isRecord(lb) || lb.callsignTiles !== true) return;
      const seg =
        typeof lb.segment === 'string' && Array.isArray(period.segments) ? period.segments.find((s) => isRecord(s) && s.id === lb.segment) : undefined;
      const segPoints = isRecord(seg) && isRecord(seg.rules) && isRecord(seg.rules.points) ? seg.rules.points : undefined;
      const points = segPoints ?? (isRecord(doc.points) ? doc.points : {});
      if (!(isRecord(points.value) && points.value.fn === 'letterValues'))
        issues.error(
          'TILES_NEED_LETTER_VALUES',
          `/leaderboards/${i}/callsignTiles`,
          'callsign tiles show letter values, so this table must be scored by letter values ({"fn":"letterValues"})',
        );
    });

  // 023 (ADR-0024): secret bonuses name real periods once each, and agree with every points.stack.
  if (isRecord(doc.secretBonuses)) {
    const sb = doc.secretBonuses;
    const segIds = new Set(Array.isArray(period.segments) ? period.segments.flatMap((s) => (isRecord(s) && typeof s.id === 'string' ? [s.id] : [])) : []);
    const seen = new Set<string>();
    if (Array.isArray(sb.commitments))
      sb.commitments.forEach((c, i) => {
        if (!isRecord(c) || typeof c.scope !== 'string') return;
        const path = `/secretBonuses/commitments/${i}/scope`;
        if (c.scope !== '*' && !segIds.has(c.scope))
          issues.error('SECRET_SCOPE_UNKNOWN', path, `"${c.scope}" isn't a period of this contest (use a segment id, or "*" for the whole contest)`);
        else if (seen.has(c.scope)) issues.error('DUPLICATE_ID', path, `"${c.scope}" already has a fingerprint`);
        seen.add(c.scope);
      });
    const stack = sb.stack === true;
    const conflict = (p: unknown, path: string) => {
      if (isRecord(p) && typeof p.stack === 'boolean' && p.stack !== stack)
        issues.error('SECRET_STACK_CONFLICT', path, `"secretBonuses.stack" is ${stack}, so this must be too (or left out)`);
    };
    conflict(doc.points, '/points/stack');
    if (Array.isArray(period.segments))
      period.segments.forEach((s, i) => isRecord(s) && isRecord(s.rules) && conflict(s.rules.points, `/period/segments/${i}/rules/points/stack`));
  }

  // 011 (ADR-0017): each segment's own rules, checked like the contest's.
  const segmentsWithRules = new Set<string>();
  if (Array.isArray(period.segments))
    period.segments.forEach((s, i) => {
      if (!isRecord(s) || !isRecord(s.rules)) return;
      if (typeof s.id === 'string') segmentsWithRules.add(s.id);
      const path = `/period/segments/${i}/rules`;
      const r = s.rules;
      if (isRecord(r.points)) checkLetterValues(r.points.value, `${path}/points/value`, issues);
      checkSlot(r.points, r.countOncePer ?? doc.countOncePer, r.aggregate ?? doc.aggregate, isRecord(r.entity) ? r.entity.of : entity.of, `${path}/points`);
      const ent = isRecord(r.entity) ? r.entity : null;
      if (ent && typeof ent.of === 'string' && ctx.qsoFieldType(ent.of) === undefined) {
        const sg = suggest(ent.of, ctx.qsoFieldNames());
        issues.error('UNKNOWN_FIELD', `${path}/entity/of`, `"${ent.of}" isn't a field rules can collect${didYouMean(sg)}`, sg);
      }
      if (ent) checkValidSet(ent.validSet, `${path}/entity/validSet`);
      checkDims(r.countOncePer, `${path}/countOncePer`);
      checkAggregate(r.aggregate, `${path}/aggregate`);
      if (isRecord(r.aggregate) && (r.aggregate.kind === 'segments' || r.aggregate.kind === 'bingo'))
        issues.error('SEGMENTS_AGGREGATE_MISPLACED', `${path}/aggregate`, `a period's own rules can't use the "${r.aggregate.kind}" total`);
      if (Array.isArray(r.bonuses))
        r.bonuses.forEach((b, j) => {
          if (!isRecord(b)) return;
          if (b.kind === 'firstToComplete')
            issues.error(
              'SEGMENT_FIRST_TO_COMPLETE',
              `${path}/bonuses/${j}`,
              '"firstToComplete" is contest-wide: put it in the contest\'s bonuses, not a period\'s',
            );
          if (b.kind === 'completeSet' && !(ent ? ent.validSet : entity.validSet))
            issues.error('MISSING_VALID_SET', `${path}/bonuses/${j}`, 'a "completeSet" bonus needs a valid set to know what the complete set is');
          if (b.kind === 'workedList' && typeof b.list === 'string') ctx.checkList(b.list, `${path}/bonuses/${j}/list`);
          checkDim(b.per, `${path}/bonuses/${j}/per`);
          if (b.kind === 'eachValue') issues.error('INVALID_VALUE', `${path}/bonuses/${j}`, "eachValue isn't available in a period's own rules");
        });
    });

  // 011 (ADR-0018): Callsign Bingo.
  const bingo = isRecord(doc.bingo) ? doc.bingo : null;
  if (bingo) {
    const size = bingo.size;
    if (size !== 3 && size !== 4 && size !== 5) issues.error('BINGO_SIZE', '/bingo/size', 'a Bingo card is 3, 4 or 5 squares across');
    if (bingo.freeCentre === true && typeof size === 'number' && size % 2 === 0)
      issues.error('BINGO_FREE_CENTRE_EVEN', '/bingo/freeCentre', `a ${size} × ${size} card has no centre square`);
    if (segmentsWithRules.size) issues.error('BINGO_WITH_SEGMENT_RULES', '/bingo', "a Bingo contest can't also give periods their own rules");
    const vs = isRecord(entity.validSet) ? entity.validSet : null;
    if (!vs) issues.error('BINGO_SET_NOT_LISTABLE', '/entity', 'a Bingo card is drawn from "entity.validSet", which this contest doesn\'t have');
    else if ('maidenhead' in vs)
      issues.error(
        'BINGO_SET_NOT_LISTABLE',
        '/entity/validSet',
        'a Bingo card needs a set that can be listed (a list, a country-file filter, prefix initials or values), not Maidenhead squares',
      );
    else if (typeof size === 'number' && size >= 3 && size <= 5) {
      const needed = size * size - (bingo.freeCentre === true ? 1 : 0);
      // Sizes known without reference data; lists and country-file filters are checked when compiled.
      const n =
        vs.builtin === 'prefixInitials'
          ? 34
          : Array.isArray(vs.values)
            ? new Set(vs.values.map((x) => (typeof x === 'string' ? x.toUpperCase() : x))).size
            : null;
      if (n !== null && n > 0 && n < needed)
        issues.error('BINGO_SET_TOO_SMALL', '/entity/validSet', `a ${size} × ${size} card needs ${needed} targets, but the set has ${n} (${needed - n} short)`);
      else if (n !== null && n > 0 && n < Math.ceil(needed * 1.2))
        issues.warn(
          'BINGO_SET_BARELY_BIGGER',
          '/entity/validSet',
          `the set (${n}) is barely bigger than a card (${needed}): every entrant's card will hold almost the same targets`,
        );
    }
  }

  // Leaderboards.
  const boardIds: string[] = [];
  const fingerprints = new Map<string, number>();
  const contestAgg = isRecord(doc.aggregate) ? doc.aggregate : {};
  if (contestAgg.kind === 'bingo' && !bingo) issues.error('BINGO_AGGREGATE_WITHOUT_CARD', '/aggregate', 'the "bingo" total needs a "bingo" card');
  if (Array.isArray(doc.leaderboards)) {
    doc.leaderboards.forEach((lb, i) => {
      if (!isRecord(lb)) return;
      const path = `/leaderboards/${i}`;
      // 011: the totals a board may use, given segment rules and Bingo.
      const ownAgg = isRecord(lb.aggregate) ? lb.aggregate : null;
      const effective = ownAgg ?? contestAgg;
      const aggPath = ownAgg ? `${path}/aggregate` : '/aggregate';
      if (ownAgg?.kind === 'bingo' && !bingo) issues.error('BINGO_AGGREGATE_WITHOUT_CARD', aggPath, 'the "bingo" total needs a "bingo" card');
      if (bingo && effective.kind !== 'bingo')
        issues.error('BINGO_AGGREGATE', aggPath, 'every leaderboard of a Bingo contest is scored from the card: use the "bingo" total');
      if (effective.kind === 'segments' && (!segmentsWithRules.size || typeof lb.segment === 'string'))
        issues.error(
          'SEGMENTS_AGGREGATE_MISPLACED',
          aggPath,
          typeof lb.segment === 'string'
            ? "a one-period leaderboard can't combine periods"
            : 'the "segments" total combines periods that have their own rules, and none do',
        );
      else if (segmentsWithRules.size && typeof lb.segment !== 'string' && effective.kind !== 'segments')
        issues.error(
          'SEGMENT_RULES_NEED_SEGMENTS_AGGREGATE',
          path,
          'some periods have their own rules, so a whole-contest leaderboard must combine them: use { "kind": "segments" }',
        );
      if (typeof lb.id === 'string') {
        if (boardIds.includes(lb.id)) issues.error('DUPLICATE_ID', `${path}/id`, `another leaderboard is already called "${lb.id}"`);
        boardIds.push(lb.id);
      }
      if (typeof lb.segment === 'string' && !segIds.has(lb.segment)) {
        const s = suggest(lb.segment, segIds);
        issues.error('UNKNOWN_SEGMENT', `${path}/segment`, `there is no period called "${lb.segment}"${didYouMean(s)}`, s);
      }
      checkDims(lb.countOncePer, `${path}/countOncePer`);
      checkDims(lb.breakdown, `${path}/breakdown`);
      checkAggregate(lb.aggregate, `${path}/aggregate`);
      const fp = canonicalJson(Object.fromEntries(Object.entries(lb).filter(([k]) => k !== 'id' && k !== 'title')));
      const twin = fingerprints.get(fp);
      if (twin !== undefined)
        issues.warn('DUPLICATE_LEADERBOARD', path, `this leaderboard ranks exactly the same entrants and contacts as leaderboard ${twin + 1}`);
      else fingerprints.set(fp, i);
    });
  }

  // Awards.
  const points = isRecord(doc.points) ? doc.points : {};
  const neverScores =
    points.value === 0 && !(Array.isArray(points.multipliers) && points.multipliers.length) && !(Array.isArray(doc.bonuses) && doc.bonuses.length);
  if (Array.isArray(doc.awards)) {
    const seen = new Set<string>();
    doc.awards.forEach((a, i) => {
      if (!isRecord(a)) return;
      const path = `/awards/${i}`;
      if (typeof a.id === 'string') {
        if (seen.has(a.id)) issues.error('DUPLICATE_ID', `${path}/id`, `another award is already called "${a.id}"`);
        seen.add(a.id);
      }
      if (typeof a.leaderboard === 'string' && !boardIds.includes(a.leaderboard)) {
        const s = suggest(a.leaderboard, boardIds);
        issues.error(
          'UNKNOWN_LEADERBOARD',
          `${path}/leaderboard`,
          `award "${String(a.id)}" refers to leaderboard "${a.leaderboard}", which doesn't exist${didYouMean(s)}`,
          s,
        );
      } else if (neverScores)
        issues.warn('AWARD_UNWINNABLE', path, 'this award can never be won: contacts score 0 points and there are no multipliers or bonuses');
    });
  }

  if (ctx.listRefs.size > LIMITS.listRefs)
    issues.error('TOO_MANY_LIST_REFS', '/', `a contest may refer to at most ${LIMITS.listRefs} lists (this one refers to ${ctx.listRefs.size})`);
}
