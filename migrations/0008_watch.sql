-- 0008_watch: the site's own health record for the season watch (feature 015,
-- specs/015-season-watch/data-model.md).
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration. Older Workers never read either addition, so
-- leaving them in place after a code rollback is harmless.
--
-- Times are INTEGER Unix seconds (UTC).

-- When the scheduled run last started. One row, written at most every 15 minutes (research R2):
-- `admin status` reports "scheduled jobs have stopped" when it is more than an hour old.
CREATE TABLE scheduler_heartbeat (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  at INTEGER NOT NULL
);

-- Consecutive failed runs of each job (error, failed, refused; research R9). Set in the same
-- statement as last_status; `admin status` reports a job at 3 or more.
ALTER TABLE job_state ADD COLUMN failures INTEGER NOT NULL DEFAULT 0;
