-- 0019_soundtrack: the Year on the Air soundtrack (feature 033, specs/033-wrapped-motion-music/data-model.md,
-- ADR-0032).
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration. The table is new and older Workers never read it,
-- so leaving it in place after a code rollback is harmless; so is the `wrapped.music` settings row.
--
-- The track is installation data uploaded by the organiser (`npm run admin -- wrapped music set`),
-- never committed: its licence doesn't allow handing the file out on its own (research R11). Its
-- details (version, type, size, sha256, title, artist, licence) live in the `wrapped.music` setting;
-- the bytes live here in chunks of 98,304 bytes (the last may be shorter), numbered from 0 with no
-- gaps, so a byte range reads only the chunks it needs (research R12, R13). At most 21 chunks fit
-- the 2,000,000-byte limit.
CREATE TABLE soundtrack_chunks (
  seq   INTEGER PRIMARY KEY CHECK (seq BETWEEN 0 AND 20),
  bytes BLOB    NOT NULL CHECK (length(bytes) BETWEEN 1 AND 98304)
);
