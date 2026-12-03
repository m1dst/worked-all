# Data Model: Go-Live Readiness

There are no database changes and no migrations. The entities below are in-memory shapes and
files.

## Launch condition

The shape 009's doctor already uses (`Check`), extended:

| Field | Type | Notes |
|---|---|---|
| `section` | `'Site' \| 'Cloudflare' \| 'Season' \| 'Safety' \| 'GitHub'` | grouping in the output |
| `name` | string | e.g. "Country file", "WAE 2027" |
| `status` | `'ok' \| 'warn' \| 'fail' \| 'unknown'` | printed ✓, !, ✗, ? |
| `blocking` | boolean | `fail` on a blocking condition sets exit 1; `warn` and `unknown` never do |
| `detail` | string | facts: counts, ages, dates, names; never a secret value |
| `fix` | string? | required when `status` is not `ok`: a command or a doc link |

**Validation:**
- each `fail` and `warn` has a `fix`;
- `detail` never contains a value read from a secret (there are none to read: only names are
  listed).

**Conditions (stable order):**
1. site health;
2. site version;
3. database;
4. migrations;
5. Worker secrets;
6. country file;
7. members list;
8. invited list;
9. club name;
10. registration mode;
11. contest state;
12. contest dates;
13. backup;
14. recovery bookmark;
15. custom domain;
16. GitHub secrets.

Thresholds: backup 7 days; country file 30 days (research R1).

## Launch check result

`{ target: 'local' | <installationId>, contest: string, now: ISO, conditions: LaunchCondition[], blocking: number }`.
This is the shape of `--json`. The exit code is `blocking > 0 ? 1 : 0`, and 2 on a usage error.

## Rehearsal step / report

| Field | Type | Notes |
|---|---|---|
| `n` | 1–12 | the order of User Story 2 |
| `name` | string | |
| `outcome` | `'passed' \| 'failed' \| 'not run'` | after a failure, later steps are "not run" |
| `ms` | number | wall time |
| `expected`, `actual` | string? | on failure only |

The report is `{ startedAt, finishedAt, totalMs, deviations: string[], steps: Step[] }`. It is
written to `test-results/rehearsal/report.json` and rendered as `report.md`. It holds synthetic
callsigns only.

## Release (radio-kit)

`{ version: '0.1.0', changelogHeading: '## 0.1.0 — YYYY-MM-DD', tag: 'v0.1.0', clean: boolean, testsPassed: boolean, ownerSteps: string[] }`

**State:**
- `prepared`: a local commit, with the release check passing;
- `pushed`, `tagged`: owner steps;
- `adopted`: Worked All switched by `kit:switch`.

## Kit dependency

`package.json` `dependencies["@sdarc/radio-kit"]`:

| From | To | Allowed |
|---|---|---|
| `file:../radio-kit` | `github:m1dst/radio-kit#v0.1.0` | yes (kit:switch) |
| `github:…#vX` | `github:…#vY` | yes |
| `github:…` | `file:…` | no (check:kit-link, 009 FR-016) |

## Runbook step (`docs/LAUNCH.md`)

| Field | Required | Rule |
|---|---|---|
| number and title | yes | `### N. Title`, with N increasing |
| When | yes | `by YYYY-MM-DD` (non-decreasing, ≤ 2026-12-31) or `after launch` (only after the dated steps) |
| Who | yes | `owner`, `organiser` or `maintainer` |
| Approval | yes | `owner approval (<why>)` or `none`. It is required to be owner approval when the command touches a real account or a public place (research R5). |
| Command | yes | one or more back-quoted commands, or `—` for a manual step (e.g. DNS) |
| Done when | yes | an observable result |
| Undo | yes | a command or "nothing to undo" |
