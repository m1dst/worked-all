-- 0011_secret_bonuses: secret bonus rules, revealed when uploads close (feature 023,
-- specs/023-scrabble-callsign-scoring/data-model.md §4, ADR-0024).
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration. Older Workers never read this table, so leaving
-- it in place after a code rollback is harmless.
--
-- Times are INTEGER Unix seconds (UTC).

-- One row per contest and scope (a segment id, or "*" for the whole contest): the secret salt
-- (32 hex), the rules (a JSON array of { when, times, label, description, template? }) and their
-- fingerprint, SHA-256 of "worked-all-secret-bonuses|<contest>|<scope>|<salt>|<canonical rules>".
-- The fingerprint is also committed in the contest's rules_json (secretBonuses.commitments), so
-- rules_hash freezes it. The salt and rules stay private until the scope's uploads close.
CREATE TABLE contest_secrets (
  contest_id  TEXT    NOT NULL REFERENCES contests (id),
  scope       TEXT    NOT NULL CHECK (length(scope) BETWEEN 1 AND 48),
  salt        TEXT    NOT NULL CHECK (length(salt) = 32 AND salt NOT GLOB '*[^0-9a-f]*'),
  rules_json  TEXT    NOT NULL CHECK (json_valid(rules_json) AND json_type(rules_json) = 'array' AND length(rules_json) <= 32768),
  fingerprint TEXT    NOT NULL CHECK (length(fingerprint) = 64 AND fingerprint NOT GLOB '*[^0-9a-f]*'),
  stored_at   INTEGER NOT NULL,
  PRIMARY KEY (contest_id, scope)
);

-- A stored scope must always match a fingerprint committed in its contest's current rules_json
-- (FR-011, FR-012), like contest_seeds' database-level guard. Write the contests row before these
-- rows in a batch. The triggers can't recompute the hash: `contest secrets --verify` does that.
CREATE TRIGGER contest_secrets_committed_insert BEFORE INSERT ON contest_secrets
WHEN NOT EXISTS (
  SELECT 1 FROM contests c, json_each(c.rules_json, '$.secretBonuses.commitments') j
   WHERE c.id = NEW.contest_id
     AND json_extract(j.value, '$.scope') = NEW.scope
     AND json_extract(j.value, '$.fingerprint') = NEW.fingerprint)
BEGIN SELECT RAISE(ABORT, 'a secret scope must match a fingerprint committed in its contest'); END;

CREATE TRIGGER contest_secrets_committed_update BEFORE UPDATE ON contest_secrets
WHEN NOT EXISTS (
  SELECT 1 FROM contests c, json_each(c.rules_json, '$.secretBonuses.commitments') j
   WHERE c.id = NEW.contest_id
     AND json_extract(j.value, '$.scope') = NEW.scope
     AND json_extract(j.value, '$.fingerprint') = NEW.fingerprint)
BEGIN SELECT RAISE(ABORT, 'a secret scope must match a fingerprint committed in its contest'); END;
