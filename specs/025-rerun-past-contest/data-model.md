# Data Model: Re-run a Finished Contest from Members' Logs

One migration, `migrations/0012_reruns.sql`. Everything else reuses existing tables.

## New tables

### `contest_reruns`

One row per contest that has been re-run from logs. It drives the public note (FR-018).

| Column | Type | Rules |
|---|---|---|
| `contest_id` | TEXT PK | references `contests (id)` |
| `note` | TEXT NOT NULL | 1–300 characters; shown on the contest's Overview and Results |
| `first_imported_at` | INTEGER NOT NULL | Unix seconds, the first real run |
| `last_imported_at` | INTEGER NOT NULL | Unix seconds, the latest real run |

### `rerun_entrants`

Who an import brought into a contest, and whether it created their record (FR-010, R5).

| Column | Type | Rules |
|---|---|---|
| `contest_id` | TEXT NOT NULL | references `contests (id)` |
| `player_id` | INTEGER NOT NULL | references `players (id)` ON DELETE CASCADE |
| `created_player` | INTEGER NOT NULL | 1 when the import created the `players` row; 0 when it used an existing account |
| `import_id` | TEXT NOT NULL | the kit `imports` row for this entrant's contacts (R9) |
| `contacts` | INTEGER NOT NULL | contacts stored so far for this entrant |
| `complete` | INTEGER NOT NULL | 1 once every contact in the entrant's log is stored |
| `imported_at` | INTEGER NOT NULL | Unix seconds, first stored |
| PK | | `(contest_id, player_id)` |

An imported record counts as **unclaimed** while its player has no live `access_key` credential.
The table doesn't store a claim flag; the credential is the truth.

## Existing tables, as the import uses them

| Table | What the import writes | Notes |
|---|---|---|
| `players` | a row (`status 'active'`) for each entrant with no account; nothing for existing accounts | no `credentials` row is ever written (R5) |
| `entries` | one row per entrant: `status 'active'`, `entered_by 'organiser'`, `grp` from the entrant list or the contest's list groups, `first_upload_at` = earliest contact time | written by `enterForRerun` (R4) |
| `declaration_changes` | as `enter()` writes for declarations in the entrant list | |
| `imports` | one completed row per entrant per contest (`mode 'merge'`, `source 'Organiser re-run: <id>'`) | counts are updated by each chunk |
| `contacts` | the entrant's contacts in the target window, through `upsertContactsStmt` | `created_at = qso_at` (R2); `first_import_id`/`last_import_id` = the `imports` row |
| `usage_daily` | each chunk's `rows_written` | the daily budget guard (R6) |
| `credits`, `scores` | only through the final `applyRebuild` | R7 |
| `audit_log` | one `rerun.import` row per real run | R9 |
| `activity` | nothing | FR-016 |

## The import source (files, never stored)

Read from a folder on the organiser's computer (contract: [contracts/cli.md](contracts/cli.md)):

- **`entrants.json`**: `[{ "callsign": "M0KYB", "group": "SWINDON"?, "declarations": { … }? }]`. The
  callsign is upper-cased; duplicates are refused. `group` is optional when the contest takes groups
  from its lists.
- **`log-<CALLSIGN>.adi`**: one or more ADIF files per entrant (`log-M0KYB.adi`,
  `log-M0KYB-2.adi`). The file names decide the entrant, and records are checked against the
  entrant's callsign and approved aliases as on an upload.
- **`--expect <file>`** (optional): `[{ "callsign", "period", "score", "board"? }]` (R11).

Each file's SHA-256 goes into the audit record. The files themselves are never sent to the site.

## States

An entrant within one import:

```text
planned ──(entry written)──> entered ──(chunks stored)──> partial ──(all stored)──> complete
                                         └──(daily budget reached)──> partial (resume next run)
```

The whole run:

```text
dry run ─────────────────────────────> report only (writes nothing)
real run: checks ─(blocking problem)─> refused, nothing written
          checks ─> entrants entered ─> contacts stored ─(budget reached)─> stopped, resumable
                                                        └─> all complete ─> rebuild ─> done
```

## Validation rules (from the spec)

- The contest exists, is `closed` or `judging`, and isn't `final` (FR-004, FR-005).
- Every entrant is eligible under the contest's entry rules with its recorded list versions (FR-006).
- Every log file has an entrant, and every entrant has a log (edge case).
- No entrant already has an entry with contacts of their own in the contest, that is, one not
  recorded in `rerun_entrants` for this contest (edge case).
- No other non-final contest's window overlaps the imported contacts, unless named with
  `--also-counts-for` (R8).
- An entrant whose account was deleted needs `--restore <CALL>` (R5).
