# CLI contract: Country Flags

## `npm run admin -- entrants home-countries <contest>|--all [--apply] --reason "<text>" [--env <name>]`

Works out each entry's home entity (data-model.md) from the contest's country file in force and the
entrant's registered callsign. It runs in local Node over D1, like `rebuild`.

- **Without `--apply`** (dry run, the default): writes nothing. Prints, for each contest, the number
  of entries to set, to change and already right, and a sample of up to 10 changes
  (`G4ABC: — → G`).
- **With `--apply`**: updates only the entries that change, in batches. Bumps each changed
  contest's public version, and records one audit entry per contest (`entrants.home_countries`:
  contest, rows changed, reason).
- `--reason` is required with `--apply`.
- Entries of withdrawn, suspended and deleted entrants are included; their pages already hide them.
- Exit code 0 on success, including when nothing changes; 1 on error.
- Safe to run again: a second run changes nothing.

Against the live site, this is a live database write and needs the owner's approval each time.

## `npm run admin -- refdata country import …` (changed output)

After the import report, prints `Entities without a flag: <prefixes>` when `unmappedEntities` finds
any, or nothing when there are none. The import's behaviour is unchanged.

## `npm run doctor` (changed)

New line: `Flags: every entity in the country file in force has a flag` or
`Flags: N entities show the placeholder for want of a table row (<prefixes>): update radio-kit's
flag table`. A warning, never a failure.

## radio-kit scripts (radio-kit repository)

- `npm run flags:snapshot -- <cty.dat>`: rewrites `src/flags/entities.snapshot.json`.
- `npm run flags:render`: rasterises flag-icons' 4:3 SVGs for every code the table uses (and `xx`)
  to `src/flags/png/<code>.png` at 32 × 24, removing pictures no longer used. Running it twice gives
  the same bytes.
