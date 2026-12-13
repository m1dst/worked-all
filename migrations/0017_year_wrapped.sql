-- 0017_year_wrapped: Year on the Air (feature 029, specs/029-year-wrapped/data-model.md, ADR-0030).
--
-- Forward-only. The tables are new and the column has a default, so older Workers ignore them;
-- leaving them in place after a code rollback is harmless. To undo an edition, run
-- `npm run admin -- wrapped <year> off`; to remove the schema, restore the D1 backup or Time Travel
-- bookmark taken before applying this migration.

-- One row per edition: the period covered, the country file used, and the link-preview picture.
CREATE TABLE wrapped_years (
  year            INTEGER PRIMARY KEY CHECK (year BETWEEN 2000 AND 2999),
  period_from     INTEGER NOT NULL,
  period_to       INTEGER NOT NULL,
  country_version TEXT    NOT NULL,
  published_at    INTEGER NOT NULL,
  showing         INTEGER NOT NULL DEFAULT 1 CHECK (showing IN (0, 1)),
  members         INTEGER NOT NULL,
  og_png          BLOB,
  og_version      INTEGER NOT NULL DEFAULT 0,
  CHECK (period_to > period_from)
);

-- One row per member per edition: the card figures only, never contacts.
CREATE TABLE wrapped_members (
  year         INTEGER NOT NULL REFERENCES wrapped_years (year) ON DELETE CASCADE,
  player_id    INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  figures_json TEXT    NOT NULL CHECK (length(figures_json) <= 8192),
  PRIMARY KEY (year, player_id)
) WITHOUT ROWID;

-- One row per edition for the club card (not written with fewer than 3 members taking part).
CREATE TABLE wrapped_club (
  year         INTEGER PRIMARY KEY REFERENCES wrapped_years (year) ON DELETE CASCADE,
  figures_json TEXT    NOT NULL CHECK (length(figures_json) <= 16384)
);

-- Each member's choice: public (the default), private, or none (don't make one).
ALTER TABLE players ADD COLUMN wrapped_choice TEXT NOT NULL DEFAULT 'public'
  CHECK (wrapped_choice IN ('public', 'private', 'none'));
