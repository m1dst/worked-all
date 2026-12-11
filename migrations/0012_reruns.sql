-- 0012_reruns: contests re-run from members' logs (feature 025,
-- specs/025-rerun-past-contest/data-model.md).
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration. Older Workers never read these tables, so leaving
-- them in place after a code rollback is harmless.
--
-- Times are INTEGER Unix seconds (UTC).

-- One row per contest re-run from logs: the public note shown on its Overview and Results (FR-018).
CREATE TABLE contest_reruns (
  contest_id        TEXT    PRIMARY KEY REFERENCES contests (id),
  note              TEXT    NOT NULL CHECK (length(note) BETWEEN 1 AND 300),
  first_imported_at INTEGER NOT NULL,
  last_imported_at  INTEGER NOT NULL
);

-- Who a re-run brought into a contest, whether it created their record, and how far their
-- contacts have been stored (a run stopped by the daily write budget carries on from here).
-- A record is unclaimed while its player has no live access key: the credential is the truth.
CREATE TABLE rerun_entrants (
  contest_id     TEXT    NOT NULL REFERENCES contests (id),
  player_id      INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  created_player INTEGER NOT NULL CHECK (created_player IN (0, 1)),
  import_id      TEXT    NOT NULL,
  contacts       INTEGER NOT NULL DEFAULT 0,
  complete       INTEGER NOT NULL DEFAULT 0 CHECK (complete IN (0, 1)),
  imported_at    INTEGER NOT NULL,
  PRIMARY KEY (contest_id, player_id)
);
