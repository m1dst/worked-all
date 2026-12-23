/**
 * Types for `@worked-all/refdata` (specs/003-reference-data/data-model.md "Pure types").
 * Times are Unix seconds (UTC), as in the rules engine.
 */
import type { ListSnapshot } from '@worked-all/rules-engine';

export type { ListSnapshot };
export type Epoch = number;

/** A parsed CSV document: the header row and the data rows (RFC 4180). */
export interface CsvTable {
  header: string[];
  rows: string[][];
  /** The line each data row starts on in the source text (the header is line 1); absent for tables built in code. */
  lines?: number[];
}

/** One membership period of a value (and group) in a list (`list_periods`). */
export interface Period {
  id?: number;
  list: string;
  value: string;
  /** '' when the list has no groups. */
  grp: string;
  validFrom: Epoch;
  /** Null while still a member. */
  validTo: Epoch | null;
  openedRev: number;
  closedRev: number | null;
  openedBy: string;
  closedBy: string | null;
}

/** A period still open (valid_to null), as the sync planner needs it. */
export interface OpenPeriod {
  id: number;
  value: string;
  grp: string;
  validFrom: Epoch;
}

/** An organiser addition or removal (`list_overrides`), active until withdrawn. */
export interface Override {
  id: number;
  value: string;
  grp: string;
  action: 'add' | 'remove';
  effectiveFrom: Epoch;
}

export type HoldReason = 'too-many-removals' | 'empty-sheet';

/** The changes a sync or import would make. Pure data; the store applies it in one batch. */
export interface SyncPlan {
  open: { value: string; grp: string; validFrom: Epoch; openedBy: string }[];
  close: { id: number; value: string; grp: string; at: Epoch; closedBy: string }[];
  counts: { added: number; removed: number; unchanged: number };
  /** Overrides now redundant (an addition for a value the sheet lists too). */
  notes: { value: string; note: 'redundant-override'; overrideId: number }[];
  /** Set when the plan must wait for the organiser's confirmation (FR-015). */
  held?: HoldReason;
}

/** One entry of a shipped list file (`contests/lists/<name>.json`). */
export interface ShippedEntry {
  value: string;
  group?: string;
  label: string;
}

export interface ShippedHistoryRecord {
  version: number;
  retrieved: string;
  note?: string;
  /** SHA-256 (hex) of that version's sorted values joined by '\n'. */
  sha256: string;
  /** Entries new in the following version. */
  added: ShippedEntry[];
  /** Entries dropped in the following version. */
  removed: ShippedEntry[];
}

export interface ShippedList {
  $schema?: string;
  schema: 'worked-all/list@1';
  name: string;
  version: number;
  title: string;
  source: string;
  sourceUrl: string;
  retrieved: string;
  licence: string;
  note?: string;
  entries: ShippedEntry[];
  history: ShippedHistoryRecord[];
}

export type ListPolicy = { policy: 'follow' } | { policy: 'pinned'; version: string };

/** A contest's reference-data policy (`contest_refdata`). */
export interface ContestRefPolicy {
  contestId: string;
  countryPolicy: 'follow' | 'pinned';
  pinnedVersion: string | null;
  membershipAt: 'qso' | 'now';
  listPolicies: Record<string, ListPolicy>;
  uploadsCloseAt: Epoch;
  status: 'draft' | 'open' | 'closed';
  frozenAt?: Epoch | null;
}

export type JobName =
  'country-check' | 'country-stage' | 'members-sync' | 'invited-sync' | 'freeze' | 'prune' | 'scoring' | 'snapshot' | 'organiser-digest' | 'newsletter' | 'qrz';

/** What one scheduled invocation did (also the log line, research R1). */
export interface JobSummary {
  event: 'refdata_jobs';
  job: JobName | 'none';
  outcome: string;
  ms: number;
  counts: Record<string, number>;
  /**
   * ADR-0041, 039: what the cron did about the scoring runner when scoring was due. `kicked`: the
   * runner has it, so the next due job ran instead; otherwise the cron scored itself (`stuck`,
   * `daily-limit`, `failed`, or `absent`: no binding, or the switch is off).
   */
  runner?: 'kicked' | 'stuck' | 'daily-limit' | 'failed' | 'absent';
}
