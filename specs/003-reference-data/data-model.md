# Data Model: Reference Data (003)

Storage is the installation's D1 database, created by `migrations/0001_refdata.sql` (the
repository's first migration). Times are Unix seconds (UTC). Shipped lists are files, not rows
(research R12).

## Country file

### `country_file_versions`

| Column | Type | Rules |
|---|---|---|
| `id` | TEXT PK | `yyyy-mm-dd` from the `=VERyyyymmdd` marker (e.g. `2026-11-30`) |
| `marker` | TEXT | the marker as found (`VER20261130`) |
| `source_url` | TEXT | where it was fetched, or `import:<filename>` for the CLI |
| `retrieved_at` | INTEGER | |
| `sha256` | TEXT | of the raw file |
| `entity_count`, `prefix_count`, `exact_count` | INTEGER | for sanity checks and display |
| `compiled_json` | TEXT | `radio-kit/cty-compiled@1`, ≈266 KB (< 2 MB row limit; always written as a bound parameter, never in SQL text, which D1 limits to 100 KB) |
| `summary_json` | TEXT | change summary against the previous version (radio-kit `CountryFileDiff`): entities, prefixes and exact calls added or removed, continent changes; null for the first version |
| `previous_id` | TEXT NULL | version it was compared with |

Rules: `id` strictly increases with each accepted version (FR-001). Rows referenced by
`contest_refdata.pinned_version` or `contest_refdata_applied` are never deleted (FR-033).

### `country_file_staging` (at most one row)

`id` (always 1), `marker`, `source_url`, `retrieved_at`, `etag`, `last_modified`, `raw_text`,
`sha256` (of the raw file, taken at check time), `stage` (`fetched` → `parsed` → `diffed` →
`applied`), `version_id` (once parsed), `cursor` (work in progress between invocations: the
compiled halves of the file while parsing, one JSON line each; the first part of the diff while
diffing). Deleted when stage `applied` completes or a refusal is recorded; the weekly prune
removes one stuck for more than 7 days.

### `country_file_refusals`

`id` INTEGER PK, `at`, `reason` (`unreachable` · `http-error` · `parse-error` · `not-newer` ·
`entity-count-collapsed` · `prefix-count-collapsed` · `too-large`), `seen_marker` NULL,
`detail` (≤ 300 chars, no file contents). radio-kit's `sanity-failed` maps to the two
`*-collapsed` reasons by its `sanityDetail` (`entities` · `aliases`); a truncated download is
`parse-error` or `entity-count-collapsed` (research R4).

## Lists

### `lists`

| Column | Type | Rules |
|---|---|---|
| `name` | TEXT PK | `[a-z0-9-]{1,40}`: `members`, `invited`, or an organiser list |
| `kind` | TEXT | `synced` (members) · `managed` (invited, organiser lists) |
| `revision` | INTEGER | +1 for every applied change (R9); version string `<name>@<revision>` |
| `updated_at` | INTEGER | |

Shipped lists (`contests/lists/*.json`) have kind `shipped` and are not rows. Each file keeps its
earlier versions in `history` (research R12), so any recorded `<name>@<version>` can be rebuilt.

### `list_periods`

| Column | Type | Rules |
|---|---|---|
| `id` | INTEGER PK | |
| `list` | TEXT FK → lists | |
| `value` | TEXT | base callsign (validated, R6) |
| `grp` | TEXT NOT NULL DEFAULT '' | club, upper case `[A-Z0-9 -]{1,30}` (invited lists); `''` for none, so the one-open-period rule can't be dodged by NULLs |
| `valid_from` | INTEGER | 0 = from the start of recorded history |
| `valid_to` | INTEGER NULL | null = still a member |
| `opened_rev`, `closed_rev` | INTEGER | list revisions that opened and closed the period |
| `opened_by`, `closed_by` | TEXT | `sync:<run>` · `override:<id>` · `import:<id>` |

Rules: at most one open period per (`list`, `value`, `grp`); periods for the same key don't
overlap. Index (`list`, `value`), (`list`, `valid_to`).
**Engine snapshot**: `ListSnapshot { name, version: "<name>@<rev>", entries: [{ value, group,
validFrom, validTo }] }`, built from the periods with `opened_rev ≤ rev` (and `closed_rev`
treated as open if `> rev`) for any revision `rev` (FR-030, FR-032).

### `list_overrides`

`id` PK, `list`, `value`, `grp` (`''` for none), `action` (`add` · `remove`), `effective_from`
(INTEGER), `reason` (1–200 chars), `author` (organiser identity), `created_at`, `withdrawn_at`
NULL, `withdrawn_by` NULL. Active = not withdrawn. Overrides win over the sheet (FR-014).

### `sync_runs`

`id` PK, `list`, `source` (`members-csv` · `invited-csv:<GROUP>` · `import`), `started_at`,
`finished_at`, `status` (`applied` · `held` · `failed` · `superseded` · `confirmed`),
`reason` NULL, counts (`rows_read`, `added`, `removed`, `rejected`, `normalised`,
`unchanged`), `report_json` (callsigns added, removed, rejected with reason, normalised
from→to; no other sheet content), `plan_json` (held runs only: the changes awaiting confirmation).

State transitions: `running → applied | held | failed`; `held → confirmed (applied) |
superseded`.

## Contests' reference data

### `contest_refdata`

| Column | Type | Rules |
|---|---|---|
| `contest_id` | TEXT PK | the rules document's `id` |
| `country_policy` | TEXT | `follow` · `pinned` (rules `referenceData.countryFile`, default `follow`) |
| `pinned_version` | TEXT NULL | required when pinned |
| `membership_at` | TEXT | `qso` · `now` (rules `entry.membershipAt`, default `qso`) |
| `list_policies_json` | TEXT | `{ "<list>": { "policy": "follow" } | { "policy": "pinned", "version": "<name>@<rev>" } }` for each list the rules use; a pinned list names the version it is pinned to, which must exist (`assertCanOpen`) |
| `uploads_close_at` | INTEGER | from the rules period |
| `status` | TEXT | `draft` · `open` · `closed` (maintained by 007; 003 reads it) |
| `frozen_at` | INTEGER NULL | set to `uploads_close_at` by the first scheduled run at or after it (FR-006); versions in force are then read at that instant |

### `contest_refdata_applied`

`contest_id`, `kind` (`country` · `list`), `name` (`country` or the list name), `version`,
`applied_at`. The latest row per (`contest_id`, `kind`, `name`) with `applied_at ≤ t` is the
version in force at *t* (FR-031). Results record the versions they were scored with by
referencing these (005).

### `changelog_entries`

`id`, `contest_id`, `at`, `kind` (`country-file` · `list`), `text` (en-GB, public),
`detail_json` (version from→to, counts; never list contents, FR-019). Feature 007 shows them on the
contest page and adds its own kinds.

### `rescore_requests`

`id`, `contest_id`, `kind` (`country` · `list`), `detail_json` (`{from, to}` versions and the
diff's changed prefixes and exact calls, or `{list, revision, values[]}`), `created_at`,
`done_at` NULL. Written by 003, consumed by 005 (research R10).

## Scheduling and audit

### `job_state`

`job` PK (`country-check` · `country-stage` · `members-sync` · `invited-sync` · `freeze` ·
`prune`), `next_run_at`, `last_run_at`, `last_status`, `last_reason` (≤ 300 chars, scrubbed of URLs
and callsigns), `cursor` (≤ 1 KB). Lets one hourly
trigger run at most one heavy step per invocation (R1).

### `audit_log`

`id`, `at`, `actor` (organiser identity or `system`), `action` (`list.add` · `list.remove` ·
`list.withdraw` · `list.import` · `sync.confirm` · `country.import` · `country.check` ·
`contest.pin`), `target`, `reason`, `detail_json`. Append-only (FR-041). Shared with later
features.

## Pure types (`packages/refdata`)

- `CsvTable` (header, rows, and each data row's line in the source), `readCallsignColumn(csv,
  column, lineOffset?) → { values, rejected[], normalised[] }` (rejected free text is reported as
  "(not a callsign)", never echoed)
- `SyncPlan { open[], close[], counts, notes[], held? }` from `planSync({ open, overrides, sheet,
  now, firstSync, by, closedUntil? })`: pure and idempotent; `planOverride` and `planImport` for an
  organiser override and one club's import. An earlier joining date re-dates a period by closing
  it with zero length and opening a new one, so earlier revisions read unchanged
- `snapshotAt(name, periods, rev) → ListSnapshot`, `memberAt(periods, value, at)`
- `resolvesDifferently(oldTable, newTable, call): boolean` and `changedCallFilter(summary) → (call) => boolean`
- `entrantContext(contest, refData, call, at) → { group, lists }` (an invited club's group)
- `ShippedList { name, version, title, source, sourceUrl, retrieved, licence, note?, entries, history: { version, retrieved, note?, sha256, added[], removed[] }[] }`
- `RefStore`: the type of `createD1RefStore(db)` in `apps/worker`. With the CLI on the same prepared-
  statement store (research R14), there is one implementation, so no separate interface was needed
