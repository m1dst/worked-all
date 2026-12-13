-- 0021_newsletter: the weekly club newsletter (feature 031, specs/031-weekly-newsletter/data-model.md,
-- ADR-0034).
--
-- Forward-only. To roll back, deploy the earlier Worker and leave these changes in place (older
-- Workers never read the new table or column, and the widened CHECK lists only admit more), or
-- restore the D1 backup (npm run admin -- backup, or a Time Travel bookmark) taken before applying it.

-- One row per ISO week: the issue's state, gathered figures and rendered email (research R3). The
-- primary key makes "at most one send a week" a database guarantee: a send is a guarded UPDATE.
CREATE TABLE newsletter_issues (
  week        TEXT    PRIMARY KEY CHECK (length(week) = 8),
  state       TEXT    NOT NULL CHECK (state IN ('preparing', 'prepared', 'held', 'sent', 'failed', 'skipped')),
  cursor      TEXT    CHECK (cursor IS NULL OR length(cursor) <= 64),
  gathered_at INTEGER,
  facts_json  TEXT    CHECK (facts_json IS NULL OR (json_valid(facts_json) AND length(facts_json) <= 65536)),
  note        TEXT    CHECK (note IS NULL OR length(note) <= 1000),
  subject     TEXT    CHECK (subject IS NULL OR length(subject) <= 200),
  html        TEXT    CHECK (html IS NULL OR length(html) <= 102400),
  text        TEXT    CHECK (text IS NULL OR length(text) <= 51200),
  acted_by    TEXT,
  reason      TEXT    CHECK (reason IS NULL OR length(reason) <= 300),
  attempts    INTEGER NOT NULL DEFAULT 0,
  sent_at     INTEGER,
  failure     TEXT    CHECK (failure IS NULL OR length(failure) <= 200),
  updated_at  INTEGER NOT NULL
) WITHOUT ROWID;

-- The credit's key behind an activity line, for Catch of the week (research R7). Written from this
-- deploy on; older lines stay NULL. Never part of a public response.
ALTER TABLE activity ADD COLUMN key TEXT CHECK (key IS NULL OR length(key) <= 200);

-- job_state: admit the 'newsletter' job (SQLite can't alter a CHECK; rebuild as 0003, 0004 and 0010
-- did, keeping 0008's failures column).
CREATE TABLE job_state_new (
  job         TEXT PRIMARY KEY CHECK (job IN ('country-check', 'country-stage', 'members-sync', 'invited-sync', 'freeze', 'prune', 'scoring', 'snapshot', 'organiser-digest', 'newsletter')),
  next_run_at INTEGER NOT NULL DEFAULT 0,
  last_run_at INTEGER,
  last_status TEXT,
  last_reason TEXT,
  cursor      TEXT CHECK (cursor IS NULL OR length(cursor) <= 1024),
  failures    INTEGER NOT NULL DEFAULT 0
);
INSERT INTO job_state_new (job, next_run_at, last_run_at, last_status, last_reason, cursor, failures)
  SELECT job, next_run_at, last_run_at, last_status, last_reason, cursor, failures FROM job_state;
-- allow-destructive: rebuilds job_state to widen its CHECK (rows copied above, as 0010 did); rollback is described at the top.
DROP TABLE job_state;
ALTER TABLE job_state_new RENAME TO job_state;
INSERT INTO job_state (job) VALUES ('newsletter');

-- organiser_notices: admit 'newsletter.failed' (research R11). Rebuilt the same way.
CREATE TABLE organiser_notices_new (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  at   INTEGER NOT NULL,
  kind TEXT    NOT NULL CHECK (kind IN ('organiser.grant', 'organiser.remove', 'email.failed', 'digest.failed', 'newsletter.failed')),
  text TEXT    NOT NULL CHECK (length(text) <= 300)
);
INSERT INTO organiser_notices_new (id, at, kind, text) SELECT id, at, kind, text FROM organiser_notices;
-- allow-destructive: rebuilds organiser_notices to widen its CHECK (rows copied above, ids kept); rollback is described at the top.
DROP TABLE organiser_notices;
ALTER TABLE organiser_notices_new RENAME TO organiser_notices;
CREATE INDEX organiser_notices_at ON organiser_notices (at);
