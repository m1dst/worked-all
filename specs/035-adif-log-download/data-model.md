# Data model: Download my log as ADIF

## Migration `0023_contact_downloads.sql` (additive, forward-only)

```sql
CREATE TABLE contact_downloads (
  id          TEXT    PRIMARY KEY,                -- 128-bit random, base64url
  player_id   INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  as_of       INTEGER NOT NULL,                   -- contacts with created_at <= as_of are in the file
  started_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,                   -- started_at + 1800
  pages       INTEGER NOT NULL DEFAULT 0,
  rows_sent   INTEGER NOT NULL DEFAULT 0,
  finished_at INTEGER                             -- set when the last page is served
);
CREATE INDEX contact_downloads_started ON contact_downloads (started_at);

ALTER TABLE usage_daily ADD COLUMN download_rows INTEGER NOT NULL DEFAULT 0;
```

**Rollback note**: drop the table and leave the column, since SQLite can't drop a column cheaply and
the column is harmless. The weekly prune deletes `contact_downloads` rows older than 30 days.

## Setting

| Key | Value | Missing |
|---|---|---|
| `downloads.contacts` | `true` / `false` | on (FR-015) |

## Audit actions

| Action | Actor | Target | Reason | Detail |
|---|---|---|---|---|
| `entrant.contacts_download` | `entrant:<id>` | callsign | — | `{ id, asOf }` |
| `settings.contact_downloads` | organiser | `on` / `off` | required | — |

## Limits and guards

| Name | Value | Where |
|---|---|---|
| `LIMITS.contactDownload` | 3 per hour per entrant (fixed window) | `identity.ts` |
| `DOWNLOAD_PAGE_ROWS` | 1,000 | `scoring/limits.ts` |
| `DOWNLOAD_ROWS_PER_DAY` | 1,000,000 rows read | `scoring/limits.ts` |
| Download lifetime | 30 minutes from start | `contact_downloads.expires_at` |

## Download states

```text
started ──page──▶ started (pages, rows_sent grow)
   │                 │
   │                 ├─ last page ─▶ finished (finished_at set)
   │                 ├─ switch off / daily guard / expired ─▶ refused (row unchanged; client stops)
   └─ never fetched ─▶ expires (pruned)
```

Refused and abandoned downloads still count towards the entrant's hourly limit (research R6).

## Contact → ADIF (radio-kit `AdifQso`)

| Stored column | ADIF field | Notes |
|---|---|---|
| `worked_call` | CALL | |
| `station_call` | STATION_CALLSIGN | Also when `station_source = 'assumed'` (same base, same fingerprint) |
| `operator` | OPERATOR | |
| `qso_at` | QSO_DATE, TIME_ON | UTC, `YYYYMMDD`, `HHMMSS` (always with seconds) |
| `band`, `band_rx` | BAND, BAND_RX | |
| `mode`, `submode` | MODE, SUBMODE | |
| `grid`, `my_grid` | GRIDSQUARE, MY_GRIDSQUARE | |
| `prop_mode`, `sat_name` | PROP_MODE, SAT_NAME | |
| `pota_ref`, `sota_ref`, `wwff_ref` | POTA_REF, SOTA_REF, WWFF_REF | |
| `my_pota_ref`, `my_sota_ref`, `my_wwff_ref` | MY_POTA_REF, MY_SOTA_REF, MY_WWFF_REF | |
| `iota`, `sig`, `sig_info` | IOTA, SIG, SIG_INFO | |
| `state`, `cnty`, `tx_pwr` | STATE, CNTY, TX_PWR | |
| `custom_json` `{contest: {field: value}}` | `APP_WORKEDALL_<CONTEST>_<FIELD>` | Upper-cased, other characters as `_`; scalars as text (research R9) |

These columns are not sent: `fingerprint`, `station_source`, `hand_entered`, the import ids and the
timestamps.
