-- 0022_qrz: QRZ.com logbook links (feature 032, specs/032-qrz-logbook-sync/data-model.md, ADR-0035).
--
-- Forward-only. To roll back, deploy the earlier Worker and leave these changes in place (older
-- Workers never read the new tables, and the widened CHECK list only admits more), or restore the
-- D1 backup (npm run admin -- backup, or a Time Travel bookmark) taken before applying it. To remove
-- the feature's data as well: DROP TABLE qrz_records; DROP TABLE qrz_links; and rebuild job_state
-- without 'qrz' as below.

-- One row per linked QRZ logbook. A site link keeps its key sealed (AES-GCM under the Worker secret
-- QRZ_KEY_SECRET) and the key's last four characters; a device link keeps neither, only the salted
-- hash used to spot the same key twice (FR-003). Times are Unix seconds.
CREATE TABLE qrz_links (
  id           INTEGER PRIMARY KEY,
  player_id    INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  callsign     TEXT    NOT NULL,
  storage      TEXT    NOT NULL CHECK (storage IN ('device', 'site')),
  key_hash     TEXT    NOT NULL UNIQUE CHECK (length(key_hash) = 64),
  key_tail     TEXT    CHECK (key_tail IS NULL OR length(key_tail) = 4),
  sealed_key   TEXT    CHECK (sealed_key IS NULL OR length(sealed_key) <= 512),
  seal_version INTEGER NOT NULL DEFAULT 1,
  first_from   TEXT    NOT NULL CHECK (first_from GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  last_logid   INTEGER NOT NULL DEFAULT 0,
  pull_state   TEXT    CHECK (pull_state IS NULL OR length(pull_state) <= 256),
  last_pull_at INTEGER,
  last_outcome TEXT    CHECK (last_outcome IS NULL OR last_outcome IN ('ok', 'empty', 'refused', 'failed', 'unreadable')),
  last_added   INTEGER NOT NULL DEFAULT 0,
  last_changed INTEGER NOT NULL DEFAULT 0,
  failures     INTEGER NOT NULL DEFAULT 0,
  paused       TEXT    CHECK (paused IS NULL OR paused IN ('refused', 'alias')),
  paused_at    INTEGER,
  next_due_at  INTEGER,
  check_due_at INTEGER,
  created_at   INTEGER NOT NULL,
  UNIQUE (player_id, callsign),
  CHECK ((storage = 'site') = (sealed_key IS NOT NULL)),
  CHECK ((storage = 'site') = (key_tail IS NOT NULL))
);
CREATE INDEX idx_qrz_links_due ON qrz_links (storage, paused, next_due_at);
CREATE INDEX idx_qrz_links_player ON qrz_links (player_id);

-- One row per stored contact pulled from QRZ: which QRZ record it came from (FR-008b). Dropped
-- records leave no row (FR-008f).
CREATE TABLE qrz_records (
  link_id     INTEGER NOT NULL REFERENCES qrz_links (id) ON DELETE CASCADE,
  logid       INTEGER NOT NULL,
  player_id   INTEGER NOT NULL,
  fingerprint TEXT    NOT NULL,
  PRIMARY KEY (link_id, logid)
) WITHOUT ROWID;
CREATE INDEX idx_qrz_records_contact ON qrz_records (player_id, fingerprint);

-- job_state: admit the 'qrz' job (SQLite can't alter a CHECK; rebuilt as 0021 did).
CREATE TABLE job_state_new (
  job         TEXT PRIMARY KEY CHECK (job IN ('country-check', 'country-stage', 'members-sync', 'invited-sync', 'freeze', 'prune', 'scoring', 'snapshot', 'organiser-digest', 'newsletter', 'qrz')),
  next_run_at INTEGER NOT NULL DEFAULT 0,
  last_run_at INTEGER,
  last_status TEXT,
  last_reason TEXT,
  cursor      TEXT CHECK (cursor IS NULL OR length(cursor) <= 1024),
  failures    INTEGER NOT NULL DEFAULT 0
);
INSERT INTO job_state_new (job, next_run_at, last_run_at, last_status, last_reason, cursor, failures)
  SELECT job, next_run_at, last_run_at, last_status, last_reason, cursor, failures FROM job_state;
-- allow-destructive: rebuilds job_state to widen its CHECK (rows copied above, as 0021 did); rollback is described at the top.
DROP TABLE job_state;
ALTER TABLE job_state_new RENAME TO job_state;
INSERT INTO job_state (job) VALUES ('qrz');
