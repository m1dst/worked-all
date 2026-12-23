-- 0024_account_actions: organisers suspend, restore and delete accounts in the site (feature 038,
-- specs/038-organiser-members/data-model.md, ADR-0042).
--
-- Forward-only. To roll back, deploy the earlier Worker and leave these changes in place (older
-- Workers never write the new notice kinds, the widened CHECK list only admits more, and an extra
-- index is ignored), or restore the D1 backup (npm run admin -- backup, or a Time Travel bookmark)
-- taken before applying it.

-- organiser_notices: admit the three account kinds (research R4). Rebuilt as 0021 did.
CREATE TABLE organiser_notices_new (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  at   INTEGER NOT NULL,
  kind TEXT    NOT NULL CHECK (kind IN ('organiser.grant', 'organiser.remove', 'email.failed', 'digest.failed', 'newsletter.failed',
                                        'entrant.suspend', 'entrant.restore', 'entrant.delete')),
  text TEXT    NOT NULL CHECK (length(text) <= 300)
);
INSERT INTO organiser_notices_new (id, at, kind, text) SELECT id, at, kind, text FROM organiser_notices;
-- allow-destructive: rebuilds organiser_notices to widen its CHECK (rows copied above, ids kept); rollback is described at the top.
DROP TABLE organiser_notices;
ALTER TABLE organiser_notices_new RENAME TO organiser_notices;
CREATE INDEX organiser_notices_at ON organiser_notices (at);

-- audit_log: an account's history on the organiser's account page (research R6). The table stays
-- append-only; its triggers are untouched.
CREATE INDEX audit_log_target ON audit_log (target, at);
