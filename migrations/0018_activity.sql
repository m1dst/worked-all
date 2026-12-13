-- 0018_activity: organiser activity summaries (feature 030, specs/030-organiser-dashboard/data-model.md, ADR-0031).
--
-- Forward-only. The tables are new, so older Workers ignore them; leaving them in place after a code
-- rollback is harmless (they simply stop being updated). To rebuild them, run
-- `npm run admin -- activity backfill`; to remove the schema, restore the D1 backup or Time Travel
-- bookmark taken before applying this migration.

-- One row per scheme per ISO week (YYYY-Www, as rank_snapshots); contest_id '*' counts each upload
-- once across all schemes. Updated when an upload finishes, never read from contacts.
CREATE TABLE activity_weeks (
  contest_id TEXT    NOT NULL,
  week       TEXT    NOT NULL CHECK (length(week) = 8),
  uploads    INTEGER NOT NULL DEFAULT 0 CHECK (uploads >= 0),
  uploaders  INTEGER NOT NULL DEFAULT 0 CHECK (uploaders >= 0),
  accepted   INTEGER NOT NULL DEFAULT 0 CHECK (accepted >= 0),
  removed    INTEGER NOT NULL DEFAULT 0 CHECK (removed >= 0),
  hand       INTEGER NOT NULL DEFAULT 0 CHECK (hand >= 0),
  improved   INTEGER NOT NULL DEFAULT 0 CHECK (improved >= 0),
  PRIMARY KEY (contest_id, week)
) WITHOUT ROWID;

-- One row per member who has finished an upload or entered a contact by hand.
CREATE TABLE member_activity (
  player_id      INTEGER PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
  last_upload_at INTEGER,
  uploads        INTEGER NOT NULL DEFAULT 0 CHECK (uploads >= 0),
  last_source    TEXT CHECK (last_source IS NULL OR length(last_source) <= 60),
  hand           INTEGER NOT NULL DEFAULT 0 CHECK (hand >= 0)
);

-- Each scheme's accepted count for an upload still being received; deleted when it is folded.
CREATE TABLE import_scheme_counts (
  import_id  TEXT    NOT NULL REFERENCES imports (id) ON DELETE CASCADE,
  contest_id TEXT    NOT NULL,
  accepted   INTEGER NOT NULL DEFAULT 0 CHECK (accepted >= 0),
  PRIMARY KEY (import_id, contest_id)
) WITHOUT ROWID;
