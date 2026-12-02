/**
 * Free-plan sizes for uploads and scoring (005 research R3, R6; docs/FREE_TIER_BUDGET.md). The
 * server, `GET /scoring/bootstrap` (`limits`), the upload page and the tests all read these.
 */

/** Contacts per upload batch. */
export const RECORDS_PER_BATCH = 250;
/** Contacts re-mapped per scoring-job step. */
export const CONTACTS_PER_STEP = 1000;
/** Batches per upload (100,000 contacts). */
export const MAX_BATCHES = 400;
/** Contests one replace upload may name. */
export const MAX_REPLACE_SCOPES = 20;
/** Largest upload request body. */
export const MAX_BATCH_BODY_BYTES = 128 * 1024;
/** Daily rows-written guards (research R9): uploads stop first, scoring a little later. */
export const UPLOAD_ROWS_PER_DAY = 70_000;
export const SCORING_ROWS_PER_DAY = 90_000;
