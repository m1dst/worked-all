# Data Model: Country Flags

**Feature**: [spec.md](spec.md) | **Research**: [research.md](research.md)

## Database (D1)

### `entries.home_entity` (new column, migration `0016_entry_home_entity.sql`)

| Column | Type | Rules |
|---|---|---|
| `home_entity` | TEXT, nullable | The primary prefix (e.g. `G`, `GM`, `EI`, `GM/s`) that the contest's country file in force gives the entrant's **registered** callsign. `NULL` when not yet worked out, or when the callsign has no entity (maritime or aeronautical mobile, unknown). `CHECK (home_entity IS NULL OR length(home_entity) BETWEEN 1 AND 12)`. |

- **Written by** `writeScoresStmts` (one `UPDATE entries SET home_entity = ?3 WHERE contest_id = ?1
  AND player_id = ?2 AND home_entity IS NOT ?3` in the batch it already sends), and by the backfill
  command (R7).
- **Read by** the leaderboard, entrant, results, award winner and Hall of Fame site-winner queries,
  through the `entries` row they already join or now join on `(contest_id, player_id)`.
- Not part of scores, credits, results revisions or certificates; changing it never changes a score
  or a published result (constitution V).
- Forward-only, additive. Rollback: older Workers never read it; leave it in place, or restore the
  D1 bookmark the deploy prints.
- Not personal data beyond the callsign it is derived from. It isn't in the data export: it can be
  worked out from the callsign and the country file, and holds nothing the entrant gave. It goes
  with the entry when the account is deleted, since entries are handled already.

No other table changes. No new audit action except the backfill command's
(`entrants.home_countries`, with contest, rows changed and reason).

## radio-kit: `@sdarc/radio-kit/flags` (new module, release v0.6.0)

### Flag code

A string naming one picture: an ISO 3166-1 alpha-2 code in lower case (`fr`, `de`, `pt`), a
flag-icons regional code (`gb-eng`, `gb-sct`, `gb-wls`), `un`, or `xx` (the placeholder, drawn by radio-kit itself, research R3). Each code has
exactly one file `src/flags/png/<code>.png`, 32 × 24.

### Entity flag table (`ENTITY_FLAGS`)

`Readonly<Record<PrimaryPrefix, { flag: FlagCode; why?: string }>>`

| Field | Rules |
|---|---|
| key | A country file primary prefix, as `Entity.primaryPrefix` (`DL`, `IT9`, `GM/s`). |
| `flag` | A flag code with a picture. `xx` for no suitable flag. |
| `why` | Required when the flag is borrowed or is the placeholder ("part of Portugal", "no flag of its own", "owner, 2026-12-12: Union flag"). |

Invariants (radio-kit tests):
1. Every entity in the committed snapshot (`src/flags/entities.snapshot.json`) has a row.
2. Every `flag` has a picture, and every picture is used by at least one row or is `xx`.
3. Every picture is a valid 32 × 24 PNG (checked with the kit's own `inspectRaster`).
4. Borrowed and placeholder rows have a `why`.

### Entity snapshot (`entities.snapshot.json`)

`{ source: string; date: string; entities: { prefix: string; name: string; dxcc: number | null }[] }`
made by `scripts/flags-snapshot.ts` from an AD1C file, used only by tests.

### Functions

| Function | Returns |
|---|---|
| `flagForEntity(prefix: string): FlagCode` | The table's flag, or `xx` for a prefix not in the table. |
| `flagForCallsign(table: CountryTable, call: string): FlagCode \| null` | The flag of `lookup(table, call)`'s entity, or `null` when the lookup isn't an entity. |
| `unmappedEntities(table: CountryTable): string[]` | Primary prefixes in `table` with no row, sorted. |

## Web: the `Flag` component

`Flag({ code }: { code: string })` → a decorative 16 × 12 `<img>` from `/flags/<code>.png` (R6).
It takes no data beyond the code, so the table stays out of the main bundle.

## API shapes (additions only)

See [contracts/http.md](contracts/http.md). Each addition is optional, so older pages ignore it:
- `flag?: string` on grid entities, next items, leaderboard rows, results rows, award winners,
  segment winners, fun award winners, Hall of Fame site winners, and the entrant view;
- `countries?` on the rules response;
- `country` on My contacts rows, plus `countryColumn` on the response.
