-- 040: switching the primary callsign to an alias (specs/040-primary-callsign-switch/data-model.md).
-- Additive: two new tables and a backfill of one of them. The kit's tables are not altered.
--
-- Rollback note: forward-only. Older code never reads the new tables, so reverting the Worker needs
-- no change here; the tables stay unused.

-- What must not change when a player's primary does (040 research R4, R12).
--   fingerprint_callsign: the callsign whose base forms the station part of the fingerprint for
--     records with no station callsign or operator. The registered callsign; set once, never updated.
--   primary_changed_at: Unix seconds of the last switch; NULL if never switched (the entrant's
--     24-hour limit, FR-016).
-- No row is written at registration: a missing row means the player has never switched, so readers
-- use the current primary. The switch inserts the row from the old primary before changing players.
CREATE TABLE player_identity (
  player_id            INTEGER PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
  fingerprint_callsign TEXT    NOT NULL CHECK (length(fingerprint_callsign) BETWEEN 3 AND 20),
  primary_changed_at   INTEGER
);
INSERT INTO player_identity (player_id, fingerprint_callsign) SELECT id, callsign FROM players;

-- What an organiser did to an entrant's account that the entrant should see, shown on their account
-- page until dismissed (040 FR-015, research R8). One row per player; a later notice replaces it.
CREATE TABLE account_notices (
  player_id   INTEGER PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
  kind        TEXT    NOT NULL CHECK (kind IN ('primary-switched')),
  detail_json TEXT    NOT NULL CHECK (length(detail_json) <= 200),
  reason      TEXT    NOT NULL CHECK (length(reason) BETWEEN 1 AND 300),
  at          INTEGER NOT NULL
);

-- The deploy-time re-score for 040's list rule (FR-009a) is not here: a migration that adds rows to
-- existing tables would also run after a restore of an older backup, and the restore's row-count
-- check would report it as a difference. The scheduled run queues it once instead
-- (scoring/alias-lists-040.ts, guarded by the setting `scoring.alias-lists-040`).
