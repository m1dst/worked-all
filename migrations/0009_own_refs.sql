-- 0009_own_refs: the entrant's own outdoor references on each contact (feature 016,
-- specs/016-parks-and-peaks/data-model.md): MY_POTA_REF, MY_SOTA_REF and MY_WWFF_REF from their
-- own log, so a contest can give a bonus for activating a park or summit (ADR-0022).
--
-- Forward-only. To roll back, restore the D1 backup (npm run admin -- backup, or a Time Travel
-- bookmark) taken before applying this migration. Older Workers never read these columns, so
-- leaving them in place after a code rollback is harmless.
--
-- Columns, not rows (constitution I): no extra row per contact. Contacts stored before this
-- migration read NULL, and a later upload of the same contact fills them (016 research R2).
ALTER TABLE contacts ADD COLUMN my_pota_ref TEXT CHECK (my_pota_ref IS NULL OR length(my_pota_ref) <= 32);
ALTER TABLE contacts ADD COLUMN my_sota_ref TEXT CHECK (my_sota_ref IS NULL OR length(my_sota_ref) <= 32);
ALTER TABLE contacts ADD COLUMN my_wwff_ref TEXT CHECK (my_wwff_ref IS NULL OR length(my_wwff_ref) <= 32);
