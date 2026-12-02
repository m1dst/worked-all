-- 0004_public: the public site (feature 006, specs/006-public-site/data-model.md).
--
-- Forward-only. To roll back, restore the D1 backup (Time Travel bookmark or export) taken before
-- applying this migration.
--
-- Times are INTEGER Unix seconds (UTC).

-- A contest's score version: bumped in the same batch as every scores write or visibility change,
-- so cached public responses are never stale (research R2).
CREATE TABLE contest_versions (
  contest_id     TEXT    PRIMARY KEY REFERENCES contests (id),
  scores_version INTEGER NOT NULL DEFAULT 0,
  updated_at     INTEGER NOT NULL
);

CREATE TABLE site_versions (
  name       TEXT    PRIMARY KEY,
  version    INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- Public responses only (never personal data beyond what leaderboards show).
CREATE TABLE public_cache (
  key        TEXT    PRIMARY KEY CHECK (length(key) <= 200),
  version    TEXT    NOT NULL,
  json       TEXT    NOT NULL CHECK (length(json) <= 1048576),
  created_at INTEGER NOT NULL
);

-- Weekly ranks for movement arrows (research R4); the last 8 weeks per contest.
CREATE TABLE rank_snapshots (
  contest_id TEXT    NOT NULL,
  board      TEXT    NOT NULL,
  week       TEXT    NOT NULL CHECK (length(week) = 8),
  player_id  INTEGER NOT NULL,
  rank       INTEGER NOT NULL,
  total      REAL    NOT NULL,
  PRIMARY KEY (contest_id, board, week, player_id)
) WITHOUT ROWID;

-- Recent credits as labels only (research R5): never a worked callsign or a contact time.
CREATE TABLE activity (
  id         INTEGER PRIMARY KEY,
  contest_id TEXT    NOT NULL REFERENCES contests (id),
  player_id  INTEGER NOT NULL REFERENCES players (id),
  at         INTEGER NOT NULL,
  label      TEXT    NOT NULL CHECK (length(label) <= 120)
);
CREATE INDEX activity_contest ON activity (contest_id, at DESC);
-- The home page's newest lines across contests.
CREATE INDEX activity_at ON activity (at DESC);

-- Past schemes as published (owner's decision 2026-12-02; research R10).
CREATE TABLE archive_schemes (
  id          TEXT    PRIMARY KEY CHECK (length(id) BETWEEN 3 AND 40),
  title       TEXT    NOT NULL CHECK (length(title) <= 120),
  year        INTEGER NOT NULL CHECK (year BETWEEN 1990 AND 2100),
  starts_on   TEXT,
  ends_on     TEXT,
  source_url  TEXT CHECK (source_url IS NULL OR length(source_url) <= 500),
  note        TEXT CHECK (note IS NULL OR length(note) <= 500),
  imported_at INTEGER NOT NULL,
  imported_by TEXT    NOT NULL,
  reason      TEXT    NOT NULL
);

CREATE TABLE archive_tables (
  scheme_id    TEXT    NOT NULL REFERENCES archive_schemes (id) ON DELETE CASCADE,
  position     INTEGER NOT NULL,
  title        TEXT    NOT NULL CHECK (length(title) <= 120),
  columns_json TEXT    NOT NULL DEFAULT '[]',
  PRIMARY KEY (scheme_id, position)
);

CREATE TABLE archive_rows (
  scheme_id      TEXT    NOT NULL,
  table_position INTEGER NOT NULL,
  row            INTEGER NOT NULL,
  place          INTEGER NOT NULL CHECK (place >= 1),
  callsign       TEXT    NOT NULL,
  score          TEXT    NOT NULL CHECK (length(score) <= 40),
  extra_json     TEXT    NOT NULL DEFAULT '[]',
  PRIMARY KEY (scheme_id, table_position, row),
  FOREIGN KEY (scheme_id, table_position) REFERENCES archive_tables (scheme_id, position) ON DELETE CASCADE
);

-- job_state: admit the weekly 'snapshot' job (SQLite can't alter a CHECK; rebuild as 0003 did).
CREATE TABLE job_state_new (
  job         TEXT PRIMARY KEY CHECK (job IN ('country-check', 'country-stage', 'members-sync', 'invited-sync', 'freeze', 'prune', 'scoring', 'snapshot')),
  next_run_at INTEGER NOT NULL DEFAULT 0,
  last_run_at INTEGER,
  last_status TEXT,
  last_reason TEXT,
  cursor      TEXT CHECK (cursor IS NULL OR length(cursor) <= 1024)
);
INSERT INTO job_state_new (job, next_run_at, last_run_at, last_status, last_reason, cursor)
  SELECT job, next_run_at, last_run_at, last_status, last_reason, cursor FROM job_state;
DROP TABLE job_state;
ALTER TABLE job_state_new RENAME TO job_state;
INSERT INTO job_state (job) VALUES ('snapshot');
