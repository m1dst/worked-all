-- 0005_results: contest lifecycle and results (feature 007, specs/007-contest-results/data-model.md).
--
-- Forward-only. To roll back, restore the D1 backup (Time Travel bookmark or export) taken before
-- applying this migration.
--
-- Times are INTEGER Unix seconds (UTC).

-- Judges' adjustments: explicit, audited, reasoned records layered on computed scores
-- (constitution V). Never deleted; undo fills the undone_* columns.
CREATE TABLE adjustments (
  id            INTEGER PRIMARY KEY,
  contest_id    TEXT    NOT NULL REFERENCES contests (id),
  player_id     INTEGER NOT NULL REFERENCES players (id),
  kind          TEXT    NOT NULL CHECK (kind IN ('disallow', 'points', 'disqualify')),
  board         TEXT,
  fingerprint   TEXT,
  amount        INTEGER,
  public_reason TEXT    NOT NULL CHECK (length(public_reason) BETWEEN 1 AND 200),
  private_note  TEXT    CHECK (private_note IS NULL OR length(private_note) <= 500),
  phase         TEXT    NOT NULL CHECK (phase IN ('judging', 'correction')),
  published_in  INTEGER,
  made_by       TEXT    NOT NULL,
  made_at       INTEGER NOT NULL,
  undone_by     TEXT,
  undone_at     INTEGER,
  undo_reason   TEXT    CHECK (undo_reason IS NULL OR length(undo_reason) <= 200),
  CHECK ((kind = 'points' AND board IS NOT NULL) OR kind <> 'points'),
  CHECK ((kind = 'disallow') = (fingerprint IS NOT NULL)),
  CHECK ((kind = 'disallow' AND board IS NULL) OR kind <> 'disallow'),
  CHECK ((kind = 'points' AND amount IS NOT NULL AND amount <> 0 AND amount BETWEEN -100000 AND 100000) OR (kind <> 'points' AND amount IS NULL))
);
CREATE INDEX adjustments_contest ON adjustments (contest_id, player_id);

-- An organiser's disallowance (research R4): kept when the entrant re-uploads the contact.
ALTER TABLE contact_exclusions ADD COLUMN adjustment_id INTEGER REFERENCES adjustments (id);

-- A published results revision. Readers only use revisions with a row here (research R7).
CREATE TABLE result_revisions (
  contest_id     TEXT    NOT NULL REFERENCES contests (id),
  revision       INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 10),
  kind           TEXT    NOT NULL CHECK (kind IN ('final', 'correction')),
  published_at   INTEGER NOT NULL,
  published_by   TEXT    NOT NULL,
  reason         TEXT    NOT NULL,
  note           TEXT    CHECK (note IS NULL OR length(note) <= 300),
  versions_json  TEXT    NOT NULL,
  engine_version TEXT    NOT NULL,
  rules_hash     TEXT    NOT NULL,
  PRIMARY KEY (contest_id, revision)
);

-- Every visible board's final table, per revision.
CREATE TABLE result_rows (
  contest_id     TEXT    NOT NULL,
  revision       INTEGER NOT NULL,
  board          TEXT    NOT NULL,
  player_id      INTEGER NOT NULL,
  rank           INTEGER NOT NULL CHECK (rank >= 1),
  callsign       TEXT    NOT NULL,
  grp            TEXT,
  total          REAL    NOT NULL CHECK (total >= 0),
  adjustment     INTEGER NOT NULL DEFAULT 0,
  breakdown_json TEXT    NOT NULL,
  bonuses_json   TEXT    NOT NULL,
  PRIMARY KEY (contest_id, revision, board, player_id)
) WITHOUT ROWID;

-- The award allocation, per revision; player_id and callsign are NULL for a place not awarded.
CREATE TABLE award_results (
  contest_id TEXT    NOT NULL,
  revision   INTEGER NOT NULL,
  award_id   TEXT    NOT NULL,
  place      INTEGER NOT NULL CHECK (place >= 1),
  seq        INTEGER NOT NULL,
  title      TEXT    NOT NULL,
  board      TEXT    NOT NULL,
  segment    TEXT,
  player_id  INTEGER,
  callsign   TEXT,
  score      REAL,
  PRIMARY KEY (contest_id, revision, award_id, place, seq)
) WITHOUT ROWID;

-- Certificates with random verification references (research R10).
CREATE TABLE certificates (
  ref           TEXT    PRIMARY KEY CHECK (length(ref) = 12),
  contest_id    TEXT    NOT NULL REFERENCES contests (id),
  revision      INTEGER NOT NULL,
  player_id     INTEGER NOT NULL,
  callsign      TEXT    NOT NULL,
  kind          TEXT    NOT NULL CHECK (kind IN ('award', 'participation')),
  award_id      TEXT,
  place         INTEGER,
  superseded_in INTEGER
);
CREATE INDEX certificates_entrant ON certificates (contest_id, player_id);
