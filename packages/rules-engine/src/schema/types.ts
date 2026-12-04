/**
 * Rules document types: `worked-all/contest@1`
 * (specs/002-contest-rules-engine/contracts/rules-document.md, which is normative).
 */

export const CONTEST_SCHEMA = 'worked-all/contest@1' as const;

export type Scalar = string | number | boolean;

/** `{ "<field>": { "<op>": operand } }` (several fields = all), or a combinator. */
export type Predicate = { all: Predicate[] } | { any: Predicate[] } | { not: Predicate } | { [field: string]: Condition };

/** One or more operator → operand pairs for a field (several = all). */
export type Condition = { [op: string]: unknown };

export interface Segment {
  id: string;
  title: string;
  start: string;
  end: string;
  uploadsCloseAt?: string;
  contacts?: ContactFilterOverride;
  /** 011 (ADR-0017): what counts in this segment, overriding the contest's counting rules. */
  rules?: SegmentRules;
}

/** 011 (ADR-0017): a segment's own counting rules. Anything not given comes from the contest. */
export interface SegmentRules {
  entity?: EntitySpec;
  countOncePer?: string[];
  points?: Points;
  aggregate?: Aggregate;
  bonuses?: Bonus[];
}

/** 011 (ADR-0018): Callsign Bingo. Each entrant's card is drawn from `entity.validSet` with the contest's seed. */
export interface Bingo {
  size: 3 | 4 | 5;
  freeCentre?: boolean;
  diagonals?: boolean;
  points: { square?: number; line: number; fullHouse: number };
}

export interface Period {
  start: string;
  end: string;
  uploadsCloseAt: string;
  segments?: Segment[];
}

export interface Declaration {
  id: string;
  label: string;
  options: string[];
  lock: 'never' | 'on-first-upload';
}

export interface Entry {
  entrants: 'anyone' | Predicate;
  groups?: { label: string; from: string };
  declarations?: Declaration[];
  membershipAt?: 'qso' | 'now';
}

export interface ContactFilter {
  bands: 'all' | string[];
  modes: 'all' | string[];
  propagation?: { exclude?: string[]; only?: string[] };
  station?: { operatorCredit: boolean; excludeStations?: string[] };
  where?: Predicate;
}

export type ContactFilterOverride = Partial<ContactFilter>;

export interface Classification {
  map: Record<string, Scalar[]>;
  of?: string;
  else: string;
}

/** 016 (ADR-0022): a value taken from the first of several fields (or dimensions) that has one. */
export interface FirstOf {
  firstOf: string[];
}

/** A named dimension: a classification of one field, or the first of several (016). */
export type Dimension = Classification | FirstOf;

export const isFirstOf = (d: Dimension): d is FirstOf => Object.hasOwn(d, 'firstOf');

export type ValidSet =
  | { list: string }
  | { countryFile: { continent?: string | string[]; includeWaeOnly?: boolean } }
  | { maidenhead: { fields: string[]; level: 2 | 4 | 6 } }
  | { builtin: 'prefixInitials' }
  | { values: Scalar[] };

export interface EntitySpec {
  of: string;
  label: string;
  labelPlural?: string;
  validSet?: ValidSet;
  displayAs?: 'code' | 'name';
}

export interface Multiplier {
  when: Predicate;
  times: number;
  label: string;
}

export interface Points {
  value: number | { fn: 'distanceKm' } | { fn: 'distanceBands'; km: number };
  multipliers?: Multiplier[];
  stack?: boolean;
}

/** ADR-0006: a group of credits (e.g. one parish in one month) with at least `minCredits` has its points multiplied. */
export interface GroupMultiplier {
  per: string[];
  minCredits: number;
  times: number;
  label: string;
}

export type Aggregate =
  | { kind: 'sum'; times?: { distinct: string }; groupMultiplier?: GroupMultiplier }
  | { kind: 'best'; per: string[]; take: number; times?: { distinct: string }; groupMultiplier?: GroupMultiplier }
  | { kind: 'count'; of: string; times?: { distinct: string } }
  /** 011: a whole-contest board combining per-segment scores (sum, or the number of segments entered). */
  | { kind: 'segments'; combine?: 'sum' | 'entered' }
  /** 011: squares, lines and a full house of the entrant's Bingo card. */
  | { kind: 'bingo' };

export type Bonus =
  | { kind: 'completeSet'; points: number; per?: string; label: string }
  | { kind: 'firstToComplete'; points: number; label: string }
  | { kind: 'workedList'; list: string; points: number; per?: string; label: string }
  /** 016 (ADR-0022): points for each different value of `of` among contacts meeting the contact rules. */
  | { kind: 'eachValue'; of: string; points: number; label: string };

export interface CustomField {
  id: string;
  label: string;
  appliesWhen?: Predicate;
  validSet: ValidSet;
  required: boolean;
}

export interface Leaderboard {
  id: string;
  title: string;
  entrants?: Predicate;
  contacts?: ContactFilterOverride;
  countOncePer?: string[];
  aggregate?: Aggregate;
  segment?: string;
  breakdown?: string[];
  hidden?: boolean;
}

export interface Award {
  id: string;
  title: string;
  leaderboard: string;
  places: number;
  minimumScore?: number;
}

export type TieBreak = 'score:desc' | 'entities:desc' | 'reachedAt:asc' | 'firstUploadAt:asc';

export interface ReferenceDataPolicy {
  countryFile?: 'follow' | 'pinned';
  countryFileVersion?: string;
  lists?: Record<string, 'follow' | 'pinned'>;
}

export interface Contest {
  schema: typeof CONTEST_SCHEMA;
  id: string;
  title: string;
  tagline?: string;
  period: Period;
  entry: Entry;
  contacts: ContactFilter;
  dimensions?: Record<string, Dimension>;
  entity: EntitySpec;
  countOncePer: string[];
  points: Points;
  aggregate: Aggregate;
  bonuses?: Bonus[];
  bingo?: Bingo;
  customFields?: CustomField[];
  referenceData?: ReferenceDataPolicy;
  leaderboards: Leaderboard[];
  awards?: Award[];
  awardPolicy?: { oneAwardPerEntrant: boolean };
  ranking?: { tieBreak: TieBreak[] };
  text?: { aim?: string; notes?: string[]; interpretations?: string[] };
}
