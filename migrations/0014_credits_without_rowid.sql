-- 0014_credits_without_rowid: one row written per credit instead of three.
--
-- D1 counts every index entry as a row written. credits was an ordinary table (the row, its
-- primary-key index and credits_player), so each credit cost 3 rows; a re-run of Scrabble 2026
-- writes about 80,000 credits. As a WITHOUT ROWID table the primary key is the table, and with the
-- key ordered (contest, player, board, key) every lookup by contest and player uses it, so
-- credits_player is no longer needed: 1 row per credit.
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration. Older Workers read the same columns, so leaving
-- the new table in place after a code rollback is harmless.

CREATE TABLE credits_new (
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
  PRIMARY KEY (contest_id, player_id, board, key)
) WITHOUT ROWID;
INSERT INTO credits_new (contest_id, board, player_id, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label)
  SELECT contest_id, board, player_id, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label FROM credits;
-- allow-destructive: rebuilds credits as a WITHOUT ROWID table (rows copied above, as 0010 and 0013 did); rollback is the backup restore described at the top.
DROP TABLE credits;
ALTER TABLE credits_new RENAME TO credits;
