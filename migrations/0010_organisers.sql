-- 0010_organisers: organisers in the site (feature 024, specs/024-organisers-in-site/data-model.md).
-- A registered entrant with a row here is an organiser. The first is made on the command line
-- (npm run admin -- organisers add <CALL>); organisers then grant and remove others in the site.
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration. Older Workers never read these tables, so
-- leaving them in place after a code rollback is harmless.
--
-- Privacy (constitution VII; owner-accepted exception, 2026-12-05): `email` is stored only for
-- organisers, deleted with the row (removing the role or deleting the account), exported with the
-- organiser's data, and never written to the audit trail.
CREATE TABLE organisers (
  player_id      INTEGER PRIMARY KEY REFERENCES players (id),
  granted_at     INTEGER NOT NULL,
  granted_by     TEXT    NOT NULL CHECK (length(granted_by) <= 80),
  email          TEXT    CHECK (email IS NULL OR length(email) <= 254),
  email_set_at   INTEGER,
  email_status   TEXT    CHECK (email_status IS NULL OR email_status IN ('ok', 'unverified', 'failed')),
  digest_keys    TEXT,
  digest_sent_at INTEGER
);

-- Notices every organiser sees in the site (organiser-list changes, email failures). Callsigns
-- only, never an email address. The prune job deletes rows older than 180 days.
CREATE TABLE organiser_notices (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  at   INTEGER NOT NULL,
  kind TEXT    NOT NULL CHECK (kind IN ('organiser.grant', 'organiser.remove', 'email.failed', 'digest.failed')),
  text TEXT    NOT NULL CHECK (length(text) <= 300)
);
CREATE INDEX organiser_notices_at ON organiser_notices (at);

-- job_state: admit the daily 'organiser-digest' job (SQLite can't alter a CHECK; rebuild as 0003
-- and 0004 did, keeping 0008's failures column).
CREATE TABLE job_state_new (
  job         TEXT PRIMARY KEY CHECK (job IN ('country-check', 'country-stage', 'members-sync', 'invited-sync', 'freeze', 'prune', 'scoring', 'snapshot', 'organiser-digest')),
  next_run_at INTEGER NOT NULL DEFAULT 0,
  last_run_at INTEGER,
  last_status TEXT,
  last_reason TEXT,
  cursor      TEXT CHECK (cursor IS NULL OR length(cursor) <= 1024),
  failures    INTEGER NOT NULL DEFAULT 0
);
INSERT INTO job_state_new (job, next_run_at, last_run_at, last_status, last_reason, cursor, failures)
  SELECT job, next_run_at, last_run_at, last_status, last_reason, cursor, failures FROM job_state;
-- allow-destructive: rebuilds job_state to widen its CHECK (rows copied above, as 0003 and 0004 did); rollback is the backup restore described at the top.
DROP TABLE job_state;
ALTER TABLE job_state_new RENAME TO job_state;
INSERT INTO job_state (job) VALUES ('organiser-digest');
