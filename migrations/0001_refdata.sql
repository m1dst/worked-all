-- 0001: reference data (specs/003-reference-data/data-model.md). Times are Unix seconds (UTC).
-- Every value is written through prepared statements with bound parameters (constitution VII).

-- Country file ---------------------------------------------------------------------------------

CREATE TABLE country_file_versions (
  id            TEXT PRIMARY KEY CHECK (id GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  marker        TEXT NOT NULL,
  source_url    TEXT NOT NULL,
  retrieved_at  INTEGER NOT NULL,
  sha256        TEXT NOT NULL,
  entity_count  INTEGER NOT NULL,
  prefix_count  INTEGER NOT NULL,
  exact_count   INTEGER NOT NULL,
  compiled_json TEXT NOT NULL,
  summary_json  TEXT,
  previous_id   TEXT REFERENCES country_file_versions(id)
);

-- At most one row (id is always 1).
CREATE TABLE country_file_staging (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  marker        TEXT NOT NULL,
  source_url    TEXT NOT NULL,
  retrieved_at  INTEGER NOT NULL,
  etag          TEXT,
  last_modified TEXT,
  raw_text      TEXT,
  sha256        TEXT,
  stage         TEXT NOT NULL CHECK (stage IN ('fetched', 'parsed', 'diffed', 'applied')),
  version_id    TEXT,
  cursor        TEXT
);

CREATE TABLE country_file_refusals (
  id          INTEGER PRIMARY KEY,
  at          INTEGER NOT NULL,
  reason      TEXT NOT NULL CHECK (reason IN ('unreachable', 'http-error', 'parse-error', 'not-newer', 'entity-count-collapsed', 'prefix-count-collapsed', 'too-large')),
  seen_marker TEXT,
  detail      TEXT NOT NULL CHECK (length(detail) <= 300)
);
CREATE INDEX country_file_refusals_at ON country_file_refusals (at);

-- Lists -----------------------------------------------------------------------------------------

CREATE TABLE lists (
  name       TEXT PRIMARY KEY CHECK (length(name) BETWEEN 1 AND 40 AND name NOT GLOB '*[^a-z0-9-]*'),
  kind       TEXT NOT NULL CHECK (kind IN ('synced', 'managed')),
  revision   INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE list_periods (
  id         INTEGER PRIMARY KEY,
  list       TEXT NOT NULL REFERENCES lists(name),
  value      TEXT NOT NULL,
  -- '' means no group, so the uniqueness rule below treats it as a value (NULLs never collide).
  grp        TEXT NOT NULL DEFAULT '' CHECK (length(grp) <= 30),
  valid_from INTEGER NOT NULL,
  valid_to   INTEGER,
  opened_rev INTEGER NOT NULL,
  closed_rev INTEGER,
  opened_by  TEXT NOT NULL,
  closed_by  TEXT,
  CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CHECK ((valid_to IS NULL) = (closed_rev IS NULL))
);
CREATE INDEX list_periods_value ON list_periods (list, value);
CREATE INDEX list_periods_open ON list_periods (list, valid_to);
-- At most one open period per (list, value, group).
CREATE UNIQUE INDEX list_periods_one_open ON list_periods (list, value, grp) WHERE valid_to IS NULL;

CREATE TABLE list_overrides (
  id             INTEGER PRIMARY KEY,
  list           TEXT NOT NULL REFERENCES lists(name),
  value          TEXT NOT NULL,
  grp            TEXT NOT NULL DEFAULT '',
  action         TEXT NOT NULL CHECK (action IN ('add', 'remove')),
  effective_from INTEGER NOT NULL,
  reason         TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 200),
  author         TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  withdrawn_at   INTEGER,
  withdrawn_by   TEXT
);
CREATE INDEX list_overrides_active ON list_overrides (list, withdrawn_at);

CREATE TABLE sync_runs (
  id          INTEGER PRIMARY KEY,
  list        TEXT NOT NULL REFERENCES lists(name),
  source      TEXT NOT NULL,
  started_at  INTEGER NOT NULL,
  finished_at INTEGER,
  status      TEXT NOT NULL CHECK (status IN ('running', 'applied', 'held', 'failed', 'superseded', 'confirmed')),
  reason      TEXT,
  rows_read   INTEGER NOT NULL DEFAULT 0,
  added       INTEGER NOT NULL DEFAULT 0,
  removed     INTEGER NOT NULL DEFAULT 0,
  rejected    INTEGER NOT NULL DEFAULT 0,
  normalised  INTEGER NOT NULL DEFAULT 0,
  unchanged   INTEGER NOT NULL DEFAULT 0,
  report_json TEXT,
  plan_json   TEXT
);
CREATE INDEX sync_runs_list ON sync_runs (list, started_at);

-- Contests' reference data ----------------------------------------------------------------------

CREATE TABLE contest_refdata (
  contest_id         TEXT PRIMARY KEY,
  country_policy     TEXT NOT NULL DEFAULT 'follow' CHECK (country_policy IN ('follow', 'pinned')),
  pinned_version     TEXT,
  membership_at      TEXT NOT NULL DEFAULT 'qso' CHECK (membership_at IN ('qso', 'now')),
  list_policies_json TEXT NOT NULL DEFAULT '{}',
  uploads_close_at   INTEGER NOT NULL,
  status             TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
  frozen_at          INTEGER,
  CHECK (country_policy = 'follow' OR pinned_version IS NOT NULL)
);

CREATE TABLE contest_refdata_applied (
  id         INTEGER PRIMARY KEY,
  contest_id TEXT NOT NULL REFERENCES contest_refdata(contest_id),
  kind       TEXT NOT NULL CHECK (kind IN ('country', 'list')),
  name       TEXT NOT NULL,
  version    TEXT NOT NULL,
  applied_at INTEGER NOT NULL
);
CREATE INDEX contest_refdata_applied_lookup ON contest_refdata_applied (contest_id, kind, name, applied_at);
CREATE INDEX contest_refdata_applied_version ON contest_refdata_applied (kind, version);

CREATE TABLE changelog_entries (
  id          INTEGER PRIMARY KEY,
  contest_id  TEXT NOT NULL,
  at          INTEGER NOT NULL,
  kind        TEXT NOT NULL,
  text        TEXT NOT NULL,
  detail_json TEXT
);
CREATE INDEX changelog_entries_contest ON changelog_entries (contest_id, at);

CREATE TABLE rescore_requests (
  id          INTEGER PRIMARY KEY,
  contest_id  TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('country', 'list')),
  detail_json TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  done_at     INTEGER
);
CREATE INDEX rescore_requests_pending ON rescore_requests (done_at, id);

-- Scheduling and audit --------------------------------------------------------------------------

CREATE TABLE job_state (
  job         TEXT PRIMARY KEY CHECK (job IN ('country-check', 'country-stage', 'members-sync', 'invited-sync', 'freeze', 'prune')),
  next_run_at INTEGER NOT NULL DEFAULT 0,
  last_run_at INTEGER,
  last_status TEXT,
  last_reason TEXT,
  cursor      TEXT CHECK (cursor IS NULL OR length(cursor) <= 1024)
);

-- Append-only (FR-041). Shared with later features, which add their own actions.
CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  at          INTEGER NOT NULL,
  actor       TEXT NOT NULL,
  action      TEXT NOT NULL,
  target      TEXT NOT NULL,
  reason      TEXT,
  detail_json TEXT
);
CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

INSERT INTO lists (name, kind, revision, updated_at) VALUES ('members', 'synced', 0, 0), ('invited', 'managed', 0, 0);
INSERT INTO job_state (job) VALUES ('country-check'), ('country-stage'), ('members-sync'), ('invited-sync'), ('freeze'), ('prune');
