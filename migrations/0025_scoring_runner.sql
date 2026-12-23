-- 039: the scoring runner (ADR-0041; specs/039-scoring-runner/data-model.md). Additive.
--
-- Rollback note: the new columns are harmless to older code, which never reads them, so rolling the
-- Worker back needs no change here. To clear the lease data as well:
--   UPDATE scoring_jobs SET leased_by = NULL, leased_until = NULL;
-- (SQLite can't drop a column cheaply; leave the columns in place.)

-- Who is stepping a job, and until when (Unix seconds, on the caller's clock): one stepper at a time
-- (039 FR-008). Null when no one is.
ALTER TABLE scoring_jobs ADD COLUMN leased_by    TEXT    CHECK (leased_by IN ('runner', 'cron', 'page'));
ALTER TABLE scoring_jobs ADD COLUMN leased_until INTEGER;

-- Rows read by scoring today, whoever steps (039 FR-006: scoring pauses at 2,500,000), and the
-- runner's rounds and last round, mirrored for `npm run doctor` (039 FR-015).
ALTER TABLE usage_daily ADD COLUMN scoring_rows_read INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usage_daily ADD COLUMN runner_rounds     INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usage_daily ADD COLUMN runner_last_at    INTEGER;
