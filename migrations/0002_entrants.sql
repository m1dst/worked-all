-- 0002: entrants and entry (specs/004-entrants-and-entry/data-model.md). Times are Unix seconds (UTC).
-- Every value is written through prepared statements with bound parameters (constitution VII).
-- Rollback: forward-only. To undo, restore the backup taken before applying this migration
-- (feature 009's backup/restore); there is no down-migration.

-- Kit-required tables (radio-kit test/schema.sql, 001 contracts/schema.md), adopted exactly. --------
-- No display_name or other personal column (constitution VII, FR-031). `imports`/`import_batches`
-- arrive with feature 005.

CREATE TABLE players (
  id         INTEGER PRIMARY KEY,
  callsign   TEXT    NOT NULL UNIQUE,
  status     TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE player_aliases (
  id         INTEGER PRIMARY KEY,
  player_id  INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  callsign   TEXT    NOT NULL UNIQUE,
  status     TEXT    NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'revoked')),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_aliases_player ON player_aliases (player_id);

CREATE TABLE credentials (
  id         INTEGER PRIMARY KEY,
  player_id  INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  kind       TEXT    NOT NULL CHECK (kind IN ('access_key', 'recovery_code')),
  verifier   TEXT    NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  created_by TEXT    NOT NULL DEFAULT 'player',
  expires_at INTEGER,
  used_at    INTEGER,
  revoked_at INTEGER
);
CREATE UNIQUE INDEX uq_live_access_key ON credentials (player_id) WHERE kind = 'access_key' AND revoked_at IS NULL;
CREATE INDEX idx_credentials_player ON credentials (player_id, kind);

CREATE TABLE sessions (
  id           INTEGER PRIMARY KEY,
  player_id    INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  token_hash   TEXT    NOT NULL UNIQUE,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at   INTEGER
);
CREATE INDEX idx_sessions_player ON sessions (player_id);
CREATE INDEX idx_sessions_expiry ON sessions (expires_at);

CREATE TABLE registration_allowlist (
  callsign   TEXT PRIMARY KEY,
  note       TEXT CHECK (note IS NULL OR length(note) <= 200),
  created_at INTEGER NOT NULL
);

CREATE TABLE rate_limits (
  bucket       TEXT    PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL
);

-- Worked All tables -------------------------------------------------------------------------------

CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT    NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE alias_requests (
  id           INTEGER PRIMARY KEY,
  player_id    INTEGER NOT NULL REFERENCES players (id),
  callsign     TEXT    NOT NULL,
  status       TEXT    NOT NULL CHECK (status IN ('requested', 'approved', 'rejected', 'withdrawn', 'revoked')),
  requested_at INTEGER NOT NULL,
  decided_at   INTEGER,
  decided_by   TEXT,
  reason       TEXT CHECK (reason IS NULL OR length(reason) <= 300)
);
CREATE UNIQUE INDEX alias_requests_one_open ON alias_requests (player_id, callsign) WHERE status = 'requested';
CREATE INDEX alias_requests_status ON alias_requests (status, requested_at);

-- Minimal contest registry; 007 drives status transitions (research R7).
CREATE TABLE contests (
  id               TEXT    PRIMARY KEY,
  title            TEXT    NOT NULL,
  status           TEXT    NOT NULL CHECK (status IN ('draft', 'published', 'open', 'closed', 'judging', 'final')),
  rules_json       TEXT    NOT NULL,
  rules_hash       TEXT    NOT NULL,
  starts_at        INTEGER NOT NULL,
  ends_at          INTEGER NOT NULL,
  uploads_close_at INTEGER NOT NULL,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);

CREATE TABLE entries (
  contest_id        TEXT    NOT NULL REFERENCES contests (id),
  player_id         INTEGER NOT NULL REFERENCES players (id),
  status            TEXT    NOT NULL CHECK (status IN ('incomplete', 'active', 'withdrawn')),
  grp               TEXT CHECK (grp IS NULL OR (length(grp) BETWEEN 1 AND 40 AND grp = upper(grp))),
  declarations_json TEXT    NOT NULL DEFAULT '{}',
  entered_at        INTEGER NOT NULL,
  entered_by        TEXT    NOT NULL CHECK (entered_by IN ('entrant', 'auto', 'organiser')),
  first_upload_at   INTEGER,
  withdrawn_at      INTEGER,
  withdrawn_by      TEXT CHECK (withdrawn_by IS NULL OR withdrawn_by IN ('entrant', 'organiser', 'deletion')),
  updated_at        INTEGER NOT NULL,
  PRIMARY KEY (contest_id, player_id)
);
CREATE INDEX entries_player ON entries (player_id);
CREATE INDEX entries_contest_status ON entries (contest_id, status, grp);

-- Append-only history of declaration choices (FR-019).
CREATE TABLE declaration_changes (
  id          INTEGER PRIMARY KEY,
  contest_id  TEXT    NOT NULL,
  player_id   INTEGER NOT NULL,
  declaration TEXT    NOT NULL,
  old_value   TEXT,
  new_value   TEXT    NOT NULL,
  at          INTEGER NOT NULL,
  actor       TEXT    NOT NULL,
  reason      TEXT CHECK (reason IS NULL OR length(reason) <= 300)
);
CREATE INDEX declaration_changes_entry ON declaration_changes (contest_id, player_id, at);
CREATE TRIGGER declaration_changes_no_update BEFORE UPDATE ON declaration_changes BEGIN SELECT RAISE(ABORT, 'declaration_changes is append-only'); END;
CREATE TRIGGER declaration_changes_no_delete BEFORE DELETE ON declaration_changes BEGIN SELECT RAISE(ABORT, 'declaration_changes is append-only'); END;

-- rescore_requests (003): widen `kind` to admit 'entrant' (alias, group, declaration, withdrawal,
-- deletion, restore). SQLite cannot alter a CHECK, so the table is rebuilt; rows and the index are kept.
CREATE TABLE rescore_requests_new (
  id          INTEGER PRIMARY KEY,
  contest_id  TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('country', 'list', 'entrant')),
  detail_json TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  done_at     INTEGER
);
INSERT INTO rescore_requests_new (id, contest_id, kind, detail_json, created_at, done_at)
  SELECT id, contest_id, kind, detail_json, created_at, done_at FROM rescore_requests;
DROP TABLE rescore_requests;
ALTER TABLE rescore_requests_new RENAME TO rescore_requests;
CREATE INDEX rescore_requests_pending ON rescore_requests (done_at, id);
