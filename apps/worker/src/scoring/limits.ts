/**
 * Free-plan sizes for uploads and scoring (005 research R3, R6; docs/FREE_TIER_BUDGET.md). The
 * server, `GET /scoring/bootstrap` (`limits`), the upload page and the tests all read these.
 */

/**
 * Contacts per upload batch: 125, research R4's fallback, applied after the 005 T049 bench (250
 * took ≈ 9 ms CPU cold with three open contests; 125 takes ≈ 5–6 ms).
 */
export const RECORDS_PER_BATCH = 125;
/** Contacts re-mapped per scoring-job step. */
export const CONTACTS_PER_STEP = 1000;
/**
 * Contacts per step when the step first had to compile the contest (a cold isolate loads the
 * country table, ≈3–4 ms): research R15's fallback, measured by apps/worker/bench/scoring.
 */
export const COLD_CONTACTS_PER_STEP = 500;
/** Batches per upload (100,000 contacts at 125 a batch). */
export const MAX_BATCHES = 800;
/** Contests one replace upload may name. */
export const MAX_REPLACE_SCOPES = 20;
/** Largest upload request body. */
export const MAX_BATCH_BODY_BYTES = 128 * 1024;
/** Daily rows-written guards (research R9): uploads stop first, scoring a little later. */
export const UPLOAD_ROWS_PER_DAY = 70_000;
export const SCORING_ROWS_PER_DAY = 90_000;
/**
 * 035 research R4: contacts per page of a member's ADIF download (keyset pages over
 * `contacts_player_time`; the browser writes the file).
 */
export const DOWNLOAD_PAGE_ROWS = 1000;
/** 035 research R7: rows read by contact downloads in a day (20% of the 5 million allowed). */
export const DOWNLOAD_ROWS_PER_DAY = 1_000_000;
/** 039 (FR-008, research R3): how long a stepper holds a job's lease, in seconds. */
export const JOB_LEASE_SECONDS = 60;
/** 039 (FR-006; owner, 2026-12-23): rows scoring may read in a UTC day, half the Free plan's 5 million. */
export const SCORING_READS_PER_DAY = 2_500_000;
