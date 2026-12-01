# Research: Reference Data (003)

All decisions below were made on 2026-12-01 with measurements on the maintainer's workstation and
sources cited inline.

## R1. One hourly scheduled trigger, jobs dispatched inside it

- **Decision**: a single cron trigger, `23 * * * *` (hourly, off the hour), runs `runScheduled`,
  which consults a `job_state` table and runs at most **one heavy step** per invocation: country
  check (every 6 hours), country processing stages, membership sync (daily from 03:00 UTC),
  invited-club syncs (daily), and freezing contests whose uploads have closed (every run, cheap).
- **Rationale**: the Free plan allows 5 cron triggers **per account** (docs/FREE_TIER_BUDGET.md),
  and a club running War Machines in the same account already uses one. Hourly runs let multi-stage
  work (R2) finish within a day while keeping each run inside 10 ms of CPU; 24 runs a day are
  negligible against 100,000 requests.
- **Alternatives**: one trigger per job (uses up the account's 5); a daily trigger only (staged
  country processing would take four days).

## R2. Country file processed in the Worker, in stages, with a local fallback

Measured in Node 24 with the real file (`VER20261130`): raw file 105 KB; `parseCountryFile`
4.9 ms; `compileCountryTable` 1.5 ms; compiled JSON 266 KB; `loadCompiledTable` 3.2 ms
(workerd 3.3 ms, 002 T079). 346 entities, 4,819 prefixes, 2,783 exact calls.

- **Decision**: the scheduled job runs the update as stages, one per invocation, each persisted
  before the next:
  1. **check**: conditional GET (`If-None-Match`/`If-Modified-Since`) of
     `https://www.country-files.com/cty/cty.dat`; read the `=VERyyyymmdd` marker by string search;
     if newer than the current version, store the raw text in `country_file_staging` (one row,
     ≈105 KB, under D1's 2 MB row limit). Network wait isn't CPU time.
  2. **parse**: `parseCountryFile` + radio-kit sanity checks + `compileCountryTable`; store the
     compiled table as a new `country_file_versions` row, or record a refusal (R4).
  3. **diff**: `diffCountryFiles(previous, new)` (radio-kit 001 T042) to the change summary
     (FR-002), stored as JSON with the version.
  4. **apply**: for each open, following, unfrozen contest: record the application, write a
     changelog entry and a rescore request (R10).
  Each stage has a workerd CPU benchmark gate of **≤ 8 ms** (2 ms headroom). If a stage can't meet
  it, the stage is split (diff by entity range), never skipped.
- **Fallback, also the organiser path** (FR-040 "trigger now"): `npm run refdata -- country import
  [<file>|--fetch]` runs the same stages locally with no CPU limit and writes the results through
  the same D1 store as the Worker, bound by the CLI (R14). Feature 009 may schedule it from a GitHub Action if a club
  prefers.
- **Rationale**: constitution I forbids unbounded work per invocation, not small bounded steps;
  doing it in the Worker meets FR-001 ("without organiser action") without any service outside the
  club's account.
- **Alternatives**: GitHub Actions only (needs a fork with secrets: fine as an option, not as the
  only path); parse at isolate load from the raw text (4.9 ms on every cold start, worse than
  loading the compiled table).

## R3. Storing versions

- **Decision**: `country_file_versions(id = 'yyyy-mm-dd', marker, source_url, retrieved_at,
  sha256, compiled_json, summary_json, entity_count)`. The id is the publication date from the
  `=VERyyyymmdd` marker (FR-002), so there is no separate publication-date column. Compiled JSON is the form the
  engine loads (3.3 ms per isolate, cached). The raw file is kept only while staging.
- Versions referenced by any contest are never deleted (FR-033); others older than 180 days are
  pruned by the scheduled job. Expected size: ≈0.3 MB per version, ≈15 versions a year.
- **Alternatives**: raw only (re-parse costs 4.9 ms per isolate); KV or R2 (not allowed as
  requirements, constitution I).

## R4. Acceptance and refusal (FR-001, FR-003, SC-002)

- **Decision**: use radio-kit's `checkForUpdate` (001 T036/T043) thresholds: complete parse,
  strictly newer marker, entity count ≥ 95% and prefix count ≥ 90% of the current version.
  Refusals are stored in `country_file_refusals(at, reason, seen_marker, detail)` and shown by
  `refdata status`. radio-kit's `sanity-failed` result carries `sanityDetail: 'entities' |
  'aliases'`, which maps to `entity-count-collapsed` / `prefix-count-collapsed`. Faults tested and
  their reasons: unreachable → `unreachable`; HTTP error → `http-error`; body over 2 MB →
  `too-large`; unparsable → `parse-error`; older or same marker → `not-newer`; collapsed →
  the matching `*-collapsed`. A **truncated** file is cut mid-download, so its tail (where most
  entities are) is missing: it is refused as `parse-error` if the cut leaves an incomplete record,
  otherwise as `entity-count-collapsed`; the fault suite tests both cuts.
- 001 tasks T035, T036, T042 and T043 are pulled forward into this feature (done in the local
  kit, as 002 did for the dxcc parser).

## R5. Membership spreadsheet

- **Decision**: the organiser publishes the club sheet as CSV (for example Google Sheets "Publish to
  web → CSV", or any URL serving CSV) and stores the URL as the Worker secret `MEMBERS_CSV_URL`; the
  column name is the variable `MEMBERS_CSV_COLUMN` (default `Callsign`). The job streams the body,
  parses RFC 4180 CSV, reads only that column, and discards the rest in memory. Nothing else is
  stored or logged; log lines carry counts, never row contents.
- Limits: body ≤ 1 MB, ≤ 5,000 rows, else the sync fails with a reason. Parsing 500 rows is well
  under 1 ms.
- The CSV reader moves from `scripts/real-data/import-scrabble.ts` into `packages/refdata` and the
  importer imports it (one copy).
- **Alternatives**: Google Sheets API (needs credentials, ties the project to Google); admin upload
  only (doesn't meet "follows the spreadsheet").

## R6. Callsign validation and normalisation (FR-012)

- **Decision**: `normalizeCallsign` then `baseCallsign` from radio-kit `ham` (relaxed in 002 T087
  for special-event calls). No base callsign: rejected (e.g. `MOIEP`, letter O). A base differing from
  the input: stored as the base and reported as normalised (`G4AJA/M0PBZ` gives G4AJA, `m0kyb/p `
  gives M0KYB). Duplicates collapse. The report lists each rejected or normalised value: these are
  callsigns, already in the list's scope (constitution VII).

## R7. Dated membership history (FR-016)

- **Decision**: `list_periods(list, value, grp, valid_from, valid_to, opened_by, closed_by)`. A value is
  a member at time *t* if some period has `valid_from ≤ t < valid_to` (`valid_to` null = open).
  This maps directly onto the engine's `ListEntry { value, group, validFrom, validTo }`, which 002
  already evaluates for `membershipAt: "qso"` and `"now"`.
- Sync algorithm (pure, in `packages/refdata`): desired = (sheet ∪ active additions) −
  active removals; open a period for each desired value without one (from the sync time, or from
  the override's effective date, or from 0 on the very first sync); close the open period of each
  value no longer desired (at the sync time or the removal's effective date). An override with an
  earlier effective date than the sync re-dates the period it opens or closes.
- **Alternatives**: snapshot copies per sync (many more rows written); "current membership only"
  (can't satisfy QSO-time evaluation).

## R8. Safety valve (FR-015)

- **Decision**: if a sync would close more than 20% of currently open periods **in the scope it
  replaces** (the whole `members` list; for `invited`, the one club (group) being synced or
  imported) (ignoring
  overrides), the run is stored as `held` with its plan; nothing changes until `refdata members
  confirm <run>`; a newer successful sync supersedes a held one. Also held: zero rows read, or the
  named column missing.

## R9. List versions (FR-031)

- **Decision**: each applied change to a list increments `lists.revision`; the version string the
  engine sees is `<name>@<revision>` (e.g. `members@37`). Shipped lists use their file version
  (`uk-counties-2015@1`). A contest records the versions in force at each application (R11), so a
  rebuild assembles exactly those (`list_periods` rows carry the revision that opened and closed
  them, so any past revision can be reconstructed).

## R10. Re-scoring is requested here and done by feature 005

- **Decision**: 003 records *what* must be re-scored; 005's scorer (which owns stored QSOs and
  credits) does it in bounded chunks. Table `rescore_requests(id, contest_id, kind, detail_json,
  created_at, done_at)`: for the country file, the from and to versions (005 re-maps contacts whose
  worked callsign resolves differently, using `resolvesDifferently(oldTable, newTable, call)`
  from `packages/refdata`, pre-filtered by the diff's changed prefixes and exact calls); for a list,
  the list, its new revision and the changed values (and, for entrant lists, the entrants).
- Until 005 exists, FR-004 and FR-018 are verified up to the request (correct contests, correct
  callsign sets, changelog entries), with a fake consumer in tests; 005's tasks complete them
  (traceability marks them partial until then).
- **Alternatives**: re-scoring inside 003 (would duplicate 005's storage and scorer).

## R11. Contest reference policy and freezing (FR-005, FR-006)

- **Decision**: `contest_refdata(contest_id, country_policy, pinned_version, membership_at,
  list_policies_json, uploads_close_at, frozen_at)` and `contest_refdata_applied(contest_id,
  kind, name, version, applied_at)`. Features 007/008 call `registerContest` when a contest is
  created or amended; the scheduled job sets `frozen_at` for every contest with
  `uploads_close_at ≤ now` before applying any update. Opening a contest pinned to a missing
  version is refused by `assertCanOpen`.

## R12. Fixed lists: sources and form

- **Decision**: committed JSON files in `contests/lists/<name>.json` with `{name, version, title,
  source, sourceUrl, retrieved, licence, note, entries, history}`, bundled into the Worker and the
  CLI (no D1 rows, no writes). The engine snapshot reads them directly.
- **Versions are kept** (FR-023, FR-032): when a list changes, the previous version's
  `{version, retrieved, note, sha256, added[], removed[]}` is appended to `history`, so
  `shippedSnapshot(name, version)` can rebuild any earlier version from the current entries and
  the recorded changes. A contest recorded with `uk-counties-2015@1` keeps getting version 1 after
  version 2 ships. Editing or removing a `history` record is refused by the list validator.
- Sources (read 2026-12-01 from the files linked on sdarc.net; text extracted locally):
  - `uk-counties-2015`: the 88 counties on the 2015 progress form
    (`SDARC-Worked-all-UK-Counties-Progress-Form-2015.docx`): Scotland 16, Northern Ireland 6,
    Wales 22, England 44 (including the Isle of Man). Spellings normalised (e.g. "D umfries & G
    alloway" to "Dumfries & Galloway"); the form's own spelling kept in `note` where changed.
  - `uk-ei-squares`: the 49 squares on the 2018 progress form
    (`SDARC-Worked-all-UK-Squares-Progress-Form-2018.docx`), IP80 to IN89. The 2016 page says "all
    UK and EI squares, including GJ, GU" (~45) and shows them only on a map; the 2018 list is used
    for both years (interpretation recorded in the 2016 preset).
  - `parishes-2023`: the 20 parishes on the 2023 score sheet
    (`Simple-Parish-Score-Sheet-New.xlsx`), with official spellings (the sheet has "Stratton St
    Margret", "South Marsdon", "Blunsden St Andrew"; Swindon Borough Council's names are used, the
    sheet's in `note`). "Westlea" (named in the 2023 page's examples) is part of West Swindon
    parish and is not a separate entry; the 002 fixture is corrected in T081.
  - `uk-postcode-areas`: the 121 geographic postcode areas of England, Wales, Scotland and Northern
    Ireland, from Wikipedia's "List of postcode areas in the United Kingdom" (revision 1385804367),
    excluding the Crown dependencies (GY, JE, IM) and non-geographic codes (BF, BX, GIR, XX, XM).
    Postcode area codes are facts; the source is cited.
- Each list has a unit test for its count and a check that every preset fixture value is in it.
- **Alternatives**: deriving squares from Natural Earth polygons (public domain): reproducible, but
  the club's own historical form is the authority for its schemes.

## R13. Who can read lists (FR-019)

- **Decision**: 003 provides read functions (`listMembersAt`, `listSizes`); the HTTP endpoints that
  expose list contents require an entrant session and arrive with feature 004 (auth) and 006
  (pages). Public endpoints expose only sizes. Contract in `contracts/refdata-api.md`.

## R14. Organiser CLI over D1

- **Decision**: `npm run refdata -- <group> <command>` (contract in `contracts/cli.md`). Its
  commands are functions over the `RefStore` interface, and the CLI uses **the same
  `createD1RefStore`** as the Worker. It gets a real `D1Database` binding from wrangler's
  `getPlatformProxy`: the local Miniflare database for `--env local`, and the club's database
  through wrangler's remote bindings (`remote: true` on the D1 binding) for `--env remote`. Every
  statement is a prepared statement with bound parameters (constitution VII), and bound values
  aren't subject to D1's 100 KB statement limit, so the ≈266 KB compiled table and ≈105 KB raw
  file are written as they are in the Worker.
- The small helper that opens the binding from an installation's wrangler config
  (`openD1({ configPath, binding, remote })`) is generic Cloudflare tooling, so it lives in
  radio-kit as `@sdarc/radio-kit/ops` (`ops/d1-binding.ts`), not here (constitution VI).
- **Rejected**: War Machines' `scripts/lib/d1.ts` (`wrangler d1 execute` with values rendered into
  the SQL text): not parameterised (constitution VII) and limited to 100 KB statements, which
  the country-file rows exceed. **Fallback** if remote bindings prove unusable: the D1 REST API
  `POST /accounts/{account}/d1/database/{db}/query` with `params`, behind the same `RefStore`.
- Tests run the same functions against Miniflare's D1 in workerd, including a country import
  larger than 100 KB.

## R15. Testing strategy

- Pure logic (`packages/refdata`): Vitest unit and fast-check property tests (sync plan idempotence:
  running the same sheet twice changes nothing; history reconstruction at any revision equals the
  state at that revision).
- Storage and jobs (`apps/worker`): `@cloudflare/vitest-plugin` with D1 migrations applied, fake
  `fetch` (radio-kit `testing`), injected clock. Fault-injection suite for SC-002.
- Budget: workerd benchmarks per scheduled stage (≤ 8 ms) and rows written per normal day
  (SC-006: ≤ 10,000, i.e. 10% of 100,000).
- Reproducibility (SC-004): build snapshots for a contest at recorded versions, score a fixture,
  apply a country update and list changes, rebuild from the recorded versions, compare
  byte-for-byte.
