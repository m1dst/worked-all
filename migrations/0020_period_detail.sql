-- 0020_period_detail: each period score's detail, and each result row's (feature 034,
-- specs/034-month-bonus-detail/data-model.md, ADR-0033).
--
-- Forward-only. To roll back, deploy the earlier Worker: older Workers never read these columns,
-- so leaving them in place is harmless. Or restore the D1 backup (npm run admin -- backup, or a
-- Time Travel bookmark) taken before applying this migration.
--
-- The detail of a board with a segment in a points contest: the counted contacts, how many earned
-- each bonus size, and the best contact (worked callsign, points, bonus). The score writer keeps it
-- beside the score; finalising and correcting copy it into the revision's rows, where it stays.
-- NULL means not worked out yet (`results detail` fills contests scored before 034).
ALTER TABLE scores ADD COLUMN detail_json TEXT
  CHECK (detail_json IS NULL OR (json_valid(detail_json) AND length(detail_json) <= 2048));
ALTER TABLE result_rows ADD COLUMN detail_json TEXT
  CHECK (detail_json IS NULL OR (json_valid(detail_json) AND length(detail_json) <= 2048));
