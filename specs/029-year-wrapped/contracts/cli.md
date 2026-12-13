# CLI contract: Year on the Air

All commands run in local Node over D1 (`--env local` by default, `--env remote` for the live site),
through the admin context, like `results fun` (026). Against the live site, every command except
the preview is a live database write and needs the owner's approval each time.

## `npm run admin -- wrapped <year> [--from YYYY-MM-DD] [--to YYYY-MM-DD]`

Preview. Writes nothing.

- Default period: 1 January to 30 November of `<year>`, UTC, inclusive. `--to` must not be after
  31 December of `<year>`, and `--from` must not be after `--to`.
- Reads every active member's contacts (R2, R3) and works out every figure (data-model.md).
- Prints: the period, the country file version, members with an edition (and how many short),
  members left out by choice (`none`), the number of cards per member (min, median, max), club
  totals, whether the club card will show, and **checks** (any figure that looks odd, each a
  warning, not a failure):
  - a member row over 6 KB (the limit is 8 KB);
  - a furthest contact over 20,000 km;
  - more than 1,000 contacts in one hour by one member;
  - contacts dated in the future.
- `--json` prints the same as JSON, including every member's figures.
- Exit 0 on success; 1 on error; 2 on a usage error.

## `npm run admin -- wrapped <year> publish --reason "<text>" [--from …] [--to …]`

Works out the figures as the preview does, then in one batch (chunked to D1's limits):

1. upserts `wrapped_years` (`showing = 1`, `published_at = now`);
2. deletes the edition's member rows and club row, and inserts the new ones;
3. writes an audit row `wrapped.publish` (data-model.md).

Then makes the link-preview picture (R11) and stores it (`wrapped.picture` audit row). If Chromium
isn't installed, says so and how to add it; publishing still succeeds.

Republishing (the edition exists) behaves the same and records `republish: true`. `--reason` is
required. Exit 0 on success, 1 on error (nothing written: the batch is all or nothing).

## `npm run admin -- wrapped <year> preview-picture --reason "<text>"`

Makes the link-preview picture again for a published edition and stores it, bumping `og_version`.

## `npm run admin -- wrapped <year> off --reason "<text>"`

Deletes the edition: the `wrapped_years` row (member and club rows go with it, `ON DELETE CASCADE`)
and records `wrapped.off`. The home banner and every page stop showing it at once. Exit 0 also when
there was nothing to delete (and says so).

## Help

`npm run admin -- help` lists the commands with one line each (`scripts/admin/help.ts`).
