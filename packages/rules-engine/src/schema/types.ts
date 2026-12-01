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
  swl: boolean;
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
  | { kind: 'count'; of: string; times?: { distinct: string } };

export type Bonus =
  | { kind: 'completeSet'; points: number; per?: string; label: string }
  | { kind: 'firstToComplete'; points: number; label: string }
  | { kind: 'workedList'; list: string; points: number; per?: string; label: string };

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
  dimensions?: Record<string, Classification>;
  entity: EntitySpec;
  countOncePer: string[];
  points: Points;
  aggregate: Aggregate;
  bonuses?: Bonus[];
  customFields?: CustomField[];
  referenceData?: ReferenceDataPolicy;
  leaderboards: Leaderboard[];
  awards?: Award[];
  awardPolicy?: { oneAwardPerEntrant: boolean };
  ranking?: { tieBreak: TieBreak[] };
  text?: { aim?: string; notes?: string[]; interpretations?: string[] };
}
