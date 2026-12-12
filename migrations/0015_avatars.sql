-- 0015_avatars: entrants' avatar photos (feature 027, specs/027-entrant-avatars/data-model.md,
-- ADR-0028).
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration. The tables are new and older Workers never read
-- them, so leaving them in place after a code rollback is harmless.
--
-- Times are INTEGER Unix seconds (UTC).

-- An entrant's photo, as two renditions made in the browser and checked by the Worker (research R2,
-- R3): at most one waiting for an organiser and one approved. An approved row's id is the photo's
-- public version (R7), so ids are never reused. Replaced, withdrawn, rejected and removed photos
-- are deleted (027 FR-017).
CREATE TABLE avatars (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id    INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  state        TEXT    NOT NULL CHECK (state IN ('waiting', 'approved')),
  type         TEXT    NOT NULL CHECK (type IN ('image/png', 'image/jpeg', 'image/webp')),
  large        BLOB    NOT NULL CHECK (length(large) BETWEEN 1 AND 48000),
  small        BLOB    NOT NULL CHECK (length(small) BETWEEN 1 AND 8000),
  sha256       TEXT    NOT NULL,
  submitted_at INTEGER NOT NULL,
  approved_at  INTEGER,
  approved_by  TEXT,
  UNIQUE (player_id, state),
  CHECK ((state = 'waiting') = (approved_at IS NULL))
);
CREATE INDEX avatars_waiting ON avatars (state, submitted_at);

-- Why an organiser rejected or removed an entrant's photo, shown on their account page until they
-- save another or dismiss it (027 FR-016d).
CREATE TABLE avatar_notices (
  player_id INTEGER PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
  kind      TEXT    NOT NULL CHECK (kind IN ('rejected', 'removed')),
  reason    TEXT    NOT NULL CHECK (length(reason) BETWEEN 1 AND 300),
  at        INTEGER NOT NULL
);
