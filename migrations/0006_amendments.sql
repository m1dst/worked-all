-- 0006_amendments: audited rules amendments (feature 008, specs/008-organiser-operations/data-model.md).
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration.
--
-- Times are INTEGER Unix seconds (UTC).

-- One row per amendment of a published, open or closed contest's rules (constitution V): both
-- hashes, the rules document before (so earlier results stay explainable), the public summary and
-- the organiser's reason. Never updated or deleted.
CREATE TABLE contest_amendments (
  id              INTEGER PRIMARY KEY,
  contest_id      TEXT    NOT NULL REFERENCES contests (id),
  from_hash       TEXT    NOT NULL,
  to_hash         TEXT    NOT NULL,
  from_rules_json TEXT    NOT NULL CHECK (length(from_rules_json) <= 262144),
  summary         TEXT    NOT NULL CHECK (length(summary) BETWEEN 1 AND 500),
  reason          TEXT    NOT NULL CHECK (length(reason) BETWEEN 1 AND 300),
  amended_by      TEXT    NOT NULL,
  amended_at      INTEGER NOT NULL,
  CHECK (from_hash <> to_hash)
);
CREATE INDEX contest_amendments_contest ON contest_amendments (contest_id, amended_at);
