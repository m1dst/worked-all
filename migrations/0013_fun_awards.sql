-- 0013_fun_awards: unofficial fun awards (feature 026, specs/026-fun-awards/data-model.md,
-- ADR-0027).
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration. Older Workers never read the new tables, and they
-- never read a 'fun' certificate, so leaving them in place after a code rollback is harmless.
--
-- Times are INTEGER Unix seconds (UTC).

-- One row per contest that has chosen fun awards; no row means off (026 FR-001, research R7).
CREATE TABLE fun_award_settings (
  contest_id    TEXT    PRIMARY KEY REFERENCES contests (id),
  enabled       INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  left_out_json TEXT    NOT NULL DEFAULT '[]',
  set_by        TEXT    NOT NULL,
  set_at        INTEGER NOT NULL,
  reason        TEXT    NOT NULL CHECK (length(reason) BETWEEN 1 AND 500)
);

-- Each fun award's winners, per results revision (026 FR-008); joint winners share a kind.
CREATE TABLE fun_award_results (
  contest_id TEXT    NOT NULL,
  revision   INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 10),
  kind       TEXT    NOT NULL,
  seq        INTEGER NOT NULL,
  player_id  INTEGER NOT NULL,
  callsign   TEXT    NOT NULL,
  measure    REAL    NOT NULL,
  figure     TEXT    NOT NULL CHECK (length(figure) BETWEEN 1 AND 120),
  joint      INTEGER NOT NULL CHECK (joint IN (0, 1)),
  PRIMARY KEY (contest_id, revision, kind, seq)
) WITHOUT ROWID;

-- certificates: admit kind 'fun' (SQLite can't alter a CHECK; rebuild as 0010 did).
CREATE TABLE certificates_new (
  ref           TEXT    PRIMARY KEY CHECK (length(ref) = 12),
  contest_id    TEXT    NOT NULL REFERENCES contests (id),
  revision      INTEGER NOT NULL,
  player_id     INTEGER NOT NULL,
  callsign      TEXT    NOT NULL,
  kind          TEXT    NOT NULL CHECK (kind IN ('award', 'participation', 'fun')),
  award_id      TEXT,
  place         INTEGER,
  superseded_in INTEGER
);
INSERT INTO certificates_new (ref, contest_id, revision, player_id, callsign, kind, award_id, place, superseded_in)
  SELECT ref, contest_id, revision, player_id, callsign, kind, award_id, place, superseded_in FROM certificates;
-- allow-destructive: rebuilds certificates to widen its CHECK (rows copied above, as 0010 did); rollback is the backup restore described at the top.
DROP TABLE certificates;
ALTER TABLE certificates_new RENAME TO certificates;
CREATE INDEX certificates_entrant ON certificates (contest_id, player_id);
