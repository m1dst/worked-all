-- 0023_contact_downloads: a member's whole log as ADIF (feature 035,
-- specs/035-adif-log-download/data-model.md, ADR-0037).
--
-- Forward-only. To roll back, deploy the earlier Worker and leave these changes in place (older
-- Workers never read the new table or column), or restore the D1 backup taken before applying it.
-- To remove the feature's data as well: DROP TABLE contact_downloads; (keep usage_daily.download_rows:
-- SQLite can't drop a column cheaply, and it is harmless).

-- One row per started download (research R6). Pages are served only for a live row of the signed-in
-- member; contacts with created_at <= as_of are in the file. Times are Unix seconds. The weekly
-- prune removes rows older than 30 days.
CREATE TABLE contact_downloads (
  id          TEXT    PRIMARY KEY,
  player_id   INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  as_of       INTEGER NOT NULL,
  started_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  pages       INTEGER NOT NULL DEFAULT 0,
  rows_sent   INTEGER NOT NULL DEFAULT 0,
  finished_at INTEGER
);
CREATE INDEX contact_downloads_started ON contact_downloads (started_at);

-- Rows read by contact downloads today (research R7): downloads stop at DOWNLOAD_ROWS_PER_DAY.
ALTER TABLE usage_daily ADD COLUMN download_rows INTEGER NOT NULL DEFAULT 0;
