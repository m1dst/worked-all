-- 0007_bingo: Callsign Bingo seeds and cards (feature 011, specs/011-bingo-and-segment-rules/data-model.md).
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration.
--
-- Times are INTEGER Unix seconds (UTC).

-- One seed per Bingo contest, created when the contest is first published (ADR-0018): 32 hex
-- characters from a secure random source, the frozen draw set (a JSON array of the sorted
-- targets), and the public fingerprint, SHA-256 of "worked-all-bingo-seed|<id>|<seed>|<members>".
-- The seed is secret until uploads close. A seed never changes: every card depends on it.
CREATE TABLE contest_seeds (
  contest_id  TEXT    PRIMARY KEY REFERENCES contests (id),
  seed        TEXT    NOT NULL CHECK (length(seed) = 32 AND seed NOT GLOB '*[^0-9a-f]*'),
  members     TEXT    NOT NULL CHECK (json_valid(members) AND json_type(members) = 'array' AND length(members) <= 65536),
  fingerprint TEXT    NOT NULL CHECK (length(fingerprint) = 64 AND fingerprint NOT GLOB '*[^0-9a-f]*'),
  created_at  INTEGER NOT NULL
);
CREATE TRIGGER contest_seeds_no_update BEFORE UPDATE ON contest_seeds BEGIN SELECT RAISE(ABORT, 'a contest seed never changes'); END;

-- Each entrant's card, written once on first need: the targets row by row ("FREE" at a free
-- centre), drawn for `callsign` from the seed and the frozen members. Account deletion (004)
-- deletes these rows itself, because it keeps the players row.
CREATE TABLE bingo_cards (
  contest_id TEXT    NOT NULL REFERENCES contests (id),
  player_id  INTEGER NOT NULL REFERENCES players (id),
  callsign   TEXT    NOT NULL CHECK (length(callsign) BETWEEN 1 AND 20),
  targets    TEXT    NOT NULL CHECK (json_valid(targets) AND json_type(targets) = 'array' AND length(targets) <= 4096),
  PRIMARY KEY (contest_id, player_id)
);
