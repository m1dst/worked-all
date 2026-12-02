-- 0003_scoring: log upload and multi-contest scoring (feature 005, specs/005-log-upload/data-model.md).
--
-- Forward-only. To roll back, restore the D1 backup (Time Travel bookmark or export) taken before
-- applying this migration; no data written by 005 survives a rollback.
--
-- Times are INTEGER Unix seconds (UTC).

-- Kit-required tables: radio-kit `test/schema.sql`, War Machines' definitions, unchanged. In Worked
-- All, `replace_games_json` holds the contest ids a replace upload replaces, and
-- `affected_games_json` the contest ids an upload touched.
CREATE TABLE imports (
  id                  TEXT    PRIMARY KEY,
  player_id           INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  client_token        TEXT    NOT NULL,
  mode                TEXT    NOT NULL CHECK (mode IN ('merge', 'replace')),
  replace_games_json  TEXT    NOT NULL DEFAULT '[]',
  source              TEXT,
  status              TEXT    NOT NULL DEFAULT 'receiving' CHECK (status IN ('receiving', 'completed')),
  batch_count         INTEGER NOT NULL,
  records_received    INTEGER NOT NULL DEFAULT 0,
  records_accepted    INTEGER NOT NULL DEFAULT 0,
  records_duplicate   INTEGER NOT NULL DEFAULT 0,
  records_rejected    INTEGER NOT NULL DEFAULT 0,
  records_removed     INTEGER NOT NULL DEFAULT 0,
  affected_games_json TEXT    NOT NULL DEFAULT '[]',
  completion_nonce    TEXT,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  completed_at        INTEGER,
  UNIQUE (player_id, client_token)
);
CREATE INDEX idx_imports_player ON imports (player_id, created_at);

CREATE TABLE import_batches (
  import_id    TEXT    NOT NULL REFERENCES imports (id) ON DELETE CASCADE,
  batch_index  INTEGER NOT NULL,
  record_count INTEGER NOT NULL,
  accepted     INTEGER NOT NULL,
  duplicate    INTEGER NOT NULL,
  rejected     INTEGER NOT NULL,
  received_at  INTEGER NOT NULL,
  PRIMARY KEY (import_id, batch_index)
);

-- Minimal contact fields only (constitution VII, FR-009, SC-009): no comments, names, QTH,
-- addresses, emails or raw ADIF. WITHOUT ROWID with one secondary index: D1 counts every index
-- entry as a row written, and the Free plan allows 100,000 a day (005 T050).
CREATE TABLE contacts (
  player_id       INTEGER NOT NULL REFERENCES players (id),
  fingerprint     TEXT    NOT NULL,
  station_call    TEXT    NOT NULL,
  station_source  TEXT    NOT NULL CHECK (station_source IN ('station_callsign', 'operator', 'assumed')),
  operator        TEXT,
  worked_call     TEXT    NOT NULL,
  qso_at          INTEGER NOT NULL,
  band            TEXT    NOT NULL,
  band_rx         TEXT,
  mode            TEXT    NOT NULL,
  submode         TEXT,
  grid            TEXT,
  my_grid         TEXT,
  prop_mode       TEXT,
  sat_name        TEXT,
  pota_ref        TEXT CHECK (pota_ref IS NULL OR length(pota_ref) <= 32),
  sota_ref        TEXT CHECK (sota_ref IS NULL OR length(sota_ref) <= 32),
  wwff_ref        TEXT CHECK (wwff_ref IS NULL OR length(wwff_ref) <= 32),
  iota            TEXT CHECK (iota IS NULL OR length(iota) <= 32),
  sig             TEXT CHECK (sig IS NULL OR length(sig) <= 32),
  sig_info        TEXT CHECK (sig_info IS NULL OR length(sig_info) <= 32),
  state           TEXT,
  cnty            TEXT,
  tx_pwr          TEXT,
  custom_json     TEXT    NOT NULL DEFAULT '{}',
  hand_entered    INTEGER NOT NULL DEFAULT 0 CHECK (hand_entered IN (0, 1)),
  first_import_id TEXT,
  last_import_id  TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  PRIMARY KEY (player_id, fingerprint)
) WITHOUT ROWID;
CREATE INDEX contacts_player_time ON contacts (player_id, qso_at);

-- Contacts a replace upload left out, per contest. Deleted when the same contact is uploaded again.
CREATE TABLE contact_exclusions (
  player_id   INTEGER NOT NULL REFERENCES players (id),
  contest_id  TEXT    NOT NULL REFERENCES contests (id),
  fingerprint TEXT    NOT NULL,
  created_at  INTEGER NOT NULL,
  import_id   TEXT,
  PRIMARY KEY (player_id, contest_id, fingerprint)
);

-- The winning credit per key: earliest contact, then smallest fingerprint (engine compareCredits).
CREATE TABLE credits (
  contest_id       TEXT    NOT NULL REFERENCES contests (id),
  board            TEXT    NOT NULL,
  player_id        INTEGER NOT NULL REFERENCES players (id),
  key              TEXT    NOT NULL,
  fingerprint      TEXT    NOT NULL,
  qso_at           INTEGER NOT NULL,
  call             TEXT    NOT NULL,
  points           REAL    NOT NULL,
  dims_json        TEXT    NOT NULL,
  bucket           TEXT,
  multiplier_label TEXT,
  PRIMARY KEY (contest_id, board, player_id, key)
);
CREATE INDEX credits_player ON credits (player_id, contest_id);

CREATE TABLE scores (
  contest_id     TEXT    NOT NULL REFERENCES contests (id),
  board          TEXT    NOT NULL,
  player_id      INTEGER NOT NULL REFERENCES players (id),
  total          REAL    NOT NULL,
  entities       INTEGER NOT NULL,
  credits        INTEGER NOT NULL,
  reached_at     INTEGER,
  completed_at   INTEGER,
  breakdown_json TEXT    NOT NULL,
  bonuses_json   TEXT    NOT NULL,
  versions_json  TEXT    NOT NULL,
  engine_version TEXT    NOT NULL,
  rules_hash     TEXT    NOT NULL,
  computed_at    INTEGER NOT NULL,
  PRIMARY KEY (contest_id, board, player_id)
);
CREATE INDEX scores_board ON scores (contest_id, board, total DESC);

-- Rebuilds of one entrant's contest, in chunked steps (research R6).
CREATE TABLE scoring_jobs (
  id            INTEGER PRIMARY KEY,
  contest_id    TEXT    NOT NULL REFERENCES contests (id),
  player_id     INTEGER NOT NULL REFERENCES players (id),
  cause         TEXT    NOT NULL CHECK (cause IN ('replace', 'country', 'list', 'alias', 'group', 'declaration', 'restore', 'custom', 'organiser')),
  request_id    INTEGER REFERENCES rescore_requests (id),
  status        TEXT    NOT NULL CHECK (status IN ('pending', 'running', 'done', 'failed')),
  cursor        TEXT,
  state_json    TEXT CHECK (state_json IS NULL OR length(state_json) <= 2097152),
  contacts_done INTEGER NOT NULL DEFAULT 0,
  attempts      INTEGER NOT NULL DEFAULT 0,
  old_total     REAL,
  new_total     REAL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  finished_at   INTEGER,
  error         TEXT CHECK (error IS NULL OR length(error) <= 300)
);
CREATE UNIQUE INDEX scoring_jobs_one_active ON scoring_jobs (contest_id, player_id) WHERE status IN ('pending', 'running');
CREATE INDEX scoring_jobs_status ON scoring_jobs (status, id);

-- Which contests of an upload have been finished (scores reduced, or a replace rebuild started).
CREATE TABLE import_finishes (
  import_id   TEXT    NOT NULL REFERENCES imports (id) ON DELETE CASCADE,
  contest_id  TEXT    NOT NULL,
  job_id      INTEGER,
  finished_at INTEGER NOT NULL,
  PRIMARY KEY (import_id, contest_id)
);

-- Progress of turning one rescore request (003/004) into jobs (research R7).
CREATE TABLE rescore_scans (
  request_id   INTEGER PRIMARY KEY REFERENCES rescore_requests (id),
  cursor       TEXT,
  jobs_created INTEGER NOT NULL DEFAULT 0,
  updated_at   INTEGER NOT NULL
);

-- Rows written per UTC day, for the Free-plan guard (research R9).
CREATE TABLE usage_daily (
  day          TEXT    PRIMARY KEY CHECK (length(day) = 10),
  rows_written INTEGER NOT NULL DEFAULT 0,
  uploads      INTEGER NOT NULL DEFAULT 0
);

-- job_state (003): admit the 'scoring' job. SQLite cannot alter a CHECK, so the table is rebuilt.
CREATE TABLE job_state_new (
  job         TEXT PRIMARY KEY CHECK (job IN ('country-check', 'country-stage', 'members-sync', 'invited-sync', 'freeze', 'prune', 'scoring')),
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
INSERT INTO job_state (job) VALUES ('scoring');
