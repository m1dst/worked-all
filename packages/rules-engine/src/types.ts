/** Engine types (specs/002-contest-rules-engine/data-model.md). All values are in memory and immutable by convention. */
import type { NormalizedQso, StationSource } from '@sdarc/radio-kit/ham';
import type { CountryTable } from '@sdarc/radio-kit/dxcc';
import type { Contest, Scalar } from './schema/types.js';

export type { Contest, Scalar };

/** Instants are Unix seconds (radio-kit convention). */
export type Epoch = number;

export interface ListEntry {
  value: string;
  group?: string;
  validFrom?: Epoch;
  validTo?: Epoch;
}

export interface ListSnapshot {
  name: string;
  version: string;
  entries: ListEntry[];
}

export interface RefData {
  countryTable: CountryTable;
  /** YYYY-MM-DD from the country file's version marker. */
  countryVersion: string;
  lists: Record<string, ListSnapshot>;
}

/** What the caller (website, CLI, tests) supplies per QSO: kit-normalised QSO plus station resolution. */
export interface EngineQso {
  qso: NormalizedQso;
  /** Station callsign the QSO is credited under (kit `resolveStation`). */
  stationCall: string;
  stationSource: StationSource;
  /** Kit `qsoFingerprint`. Unique per entrant. */
  fingerprint: string;
  /** Entrant-supplied values for the contest's custom fields. */
  custom?: Record<string, string>;
  /**
   * When the site first stored the contact (epoch seconds). A contact that arrived at or after its
   * segment's `uploadsCloseAt` doesn't count (007 research R3). Absent: no deadline applies.
   */
  receivedAt?: Epoch;
}

export interface EntrantContext {
  entrantId: string;
  callsign: string;
  aliases: string[];
  group: string | null;
  declarations: Record<string, string>;
  /** List names the entrant is on now. */
  lists: string[];
  firstUploadAt: Epoch | null;
  /** Callsign Bingo (011, ADR-0018): the entrant's card, size² targets row by row, 'FREE' where free. Supplied by the caller. */
  card?: string[];
}

/** A QSO plus the derived field values the contest needs. Absent values are `undefined`. */
export interface EnrichedQso {
  source: EngineQso;
  qsoAt: Epoch;
  fingerprint: string;
  values: Record<string, Scalar | undefined>;
  /** Set when a value was approximated (e.g. distance from country centres). */
  approximations: string[];
}

export interface CandidateCredit {
  board: string;
  key: string;
  qsoAt: Epoch;
  fingerprint: string;
  /** The worked callsign (for explanations such as "first worked with DL1ABC"). */
  call: string;
  points: number;
  /** Values of the countOncePer and breakdown dimensions, plus `entity`. */
  dims: Record<string, Scalar>;
  /** Bucket for `best` aggregates (canonical string), else undefined. */
  bucket?: string;
  multiplierLabel?: string;
  /** 023 (ADR-0024): set when a secret bonus applied: "<scope>#<index>". The label is then neutral ("Secret bonus ×3"). */
  secretRef?: string;
}

export interface BonusAward {
  kind: string;
  label: string;
  points: number;
  at: Epoch;
}

export interface Score {
  entrantId: string;
  board: string;
  total: number;
  breakdown: Record<string, number>;
  /** Distinct entities collected. */
  entities: number;
  bonuses: BonusAward[];
  reachedAt: Epoch | null;
  credits: number;
  /** When the entrant completed the valid set, if they have. */
  completedAt?: Epoch;
  /** Reference data versions the score was computed with (FR-032). */
  versions?: { country: string; lists: Record<string, string> };
}

export interface Standing {
  entrantId: string;
  board: string;
  rank: number;
  score: Score;
}

export interface AwardResult {
  awardId: string;
  title: string;
  board: string;
  place: number;
  entrantId: string | null;
  score: number | null;
}

export type ExplanationCode =
  | 'ENTRANT_NOT_ELIGIBLE'
  | 'OUTSIDE_PERIOD'
  | 'BAND_EXCLUDED'
  | 'MODE_EXCLUDED'
  | 'PROPAGATION_EXCLUDED'
  | 'STATION_EXCLUDED'
  | 'FIELD_MISSING'
  | 'ENTITY_UNKNOWN'
  | 'FILTER_NOT_MET'
  | 'ENTITY_NOT_IN_SET'
  | 'NOT_ON_CARD'
  | 'ALREADY_CREDITED'
  | 'COUNTED';

export interface Explanation {
  board: string;
  outcome: 'counted' | 'not-counted';
  code: ExplanationCode;
  message: string;
  credit?: {
    key: string;
    label: string;
    points: number;
    /**
     * Owner, 2026-12-14: a contact scored by its callsign's letter values. `times` is its bonus (1 for
     * none) and `bonus` the bonus's name as the message gives it, so a page can show tiles and a badge.
     */
    letters?: { times: number; bonus?: string };
  };
  supersededBy?: { call: string; qsoAt: Epoch };
  /** 023 (ADR-0024): a secret bonus applied; its rule is named only once its period is revealed. */
  secret?: { times: number; revealed: boolean; label?: string; description?: string };
}

export interface Issue {
  severity: 'error' | 'warning';
  code: string;
  /** JSON Pointer into the document, e.g. "/awards/1/leaderboard". */
  path: string;
  message: string;
  suggestion?: string;
}

export interface ChangeEntry {
  at: Epoch;
  kind: 'amendment' | 'reference-data';
  summary: string;
  fromHash?: string;
  toHash?: string;
  fromVersion?: string;
  toVersion?: string;
}
