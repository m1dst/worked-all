# Implementation Plan: QRZ Logbook Sync

**Branch**: `032-qrz-logbook-sync` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/032-qrz-logbook-sync/spec.md`

## Summary

Members link their QRZ.com logbooks, one key per callsign they hold, and choose for each key where
it lives:

- **On this device** (US1): the browser keeps the key and pulls through a thin relay endpoint
  (`POST /api/v1/me/qrz/fetch`), one QRZ request per call. The browser parses the ADIF with
  radio-kit's existing parser, shows the usual upload preview, and sends the contacts through the
  unchanged import protocol (005).
- **On the site** (US2): the key is sealed with AES-GCM under a Worker secret (`QRZ_KEY_SECRET`).
  A new `qrz` job in the five-minute scheduled runner pulls overdue keys, a page of 125 at a time.
  It feeds each page through the same scoring store an upload uses (`createScoringStore` +
  `handleImportBatch`), as an import whose `source` is `qrz:<callsign>`.

Both paths record, per stored contact, which QRZ record it came from (`qrz_records`). The next pull
also asks for records changed since the day before the last pull. The weekly deletion check (stored
keys) or "Check for deletions" (device keys) compares QRZ's log id list with the site's. When a
record was edited or deleted, the site excludes the old contact in the existing
`contact_exclusions` table, as "replace" does, and queues an entrant re-score of the schemes still
open for uploads (US4).

The QRZ Logbook client and a small AES-GCM "seal" helper are generic, so they go into radio-kit,
released as v0.9.0 with the owner's OK. The client covers the option grammar, the request, the
reply decoding and the error classes. WorkedAll keeps the links, the job, the routes and the pages.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, and the site's supported browsers.

**Primary Dependencies**: no new packages.
- radio-kit gains a `./qrz` entry point (Logbook API client) and `sealSecret` / `openSecret` in
  `./auth`, using WebCrypto only. These ship as a release, v0.9.0, tagged with the owner's OK.
- The ADIF parser (`@sdarc/radio-kit/adif`, `parseAdif`, `recordToQsoInput`) is reused in the
  browser and in the Worker. It uses only `TextDecoder`.

**Storage**: D1 migration `0022_qrz.sql` (031 takes 0021):
- `qrz_links`: one row per linked logbook;
- `qrz_records`: one row per stored contact pulled from QRZ;
- `job_state` rebuilt to add `qrz` to its CHECK list.

See [data-model.md](data-model.md). Device keys and their pull position live in `localStorage`
only.

**Testing**:
- Vitest for radio-kit:
  - the option grammar and its refusals;
  - reply decoding of recorded fixtures (OK, empty, FAIL / AUTH, HTML error page, LOGIDS);
  - `sealSecret` / `openSecret` round trip, wrong key and tampering.
- Vitest in the Workers pool, against a QRZ stub served through `deps.fetch`:
  - the relay's checks and its single outgoing request;
  - links, add and remove;
  - the job's timetable, paging, CPU stop and resume;
  - refused and failing keys;
  - edits, deletions and exclusions;
  - credits identical to a file upload of the same contacts (golden, SC-002 / SC-006);
  - no key in the database, logs or audit (SC-005).
- Web tests for the QRZ panel on the upload page and the Account section.
- Playwright: the device pull with a stubbed relay at desktop and 320 px, with axe.
- `npm run bench` gains a "QRZ page" case: parse 125 records plus store, cold and warm (FR-006).
- By hand, once, before release: one pull against a real QRZ logbook with the owner's key
  (research R1 lists what to confirm).

**Target Platform**: a Cloudflare Worker with D1 and static assets on the Free plan, plus the React
SPA.

**Project Type**: a web application (Worker API, scheduled job, React SPA) in the existing monorepo,
plus radio-kit.

**Performance Goals**:
- Relay: one outgoing request; CPU is a few hundred µs, since the browser does the parsing.
- Job: one run fetches at most 2 pages at once, then parses and stores pages until 6 ms of CPU
  (`STEP_CPU_MS`) are used. A cold page of 125 has to stay ≤ 8 ms with parsing (bench gate;
  otherwise the page size drops to 100).
- 100 stored keys, each pulled once a day, take about 100–150 job steps out of 288 runs a day (SC-004).

**Constraints**:
- 10 ms CPU and 50 subrequests per invocation.
- The D1 Free daily limits: `qrz_records` adds one row write per stored pulled contact.
- No raw reply kept between runs (FR-012c).
- No key in logs, audit, exports or organiser views (FR-004).
- WCAG AA, no inline styles (CSP), main bundle ≤ 150 KB gzipped: the QRZ panel is lazy-loaded with
  the upload page.

**Scale/Scope**: 20 members live; designed for 300 members and 100 stored keys.

## Constitution Check

*GATE: before Phase 0, re-checked after Phase 1.*

| Principle | Check | Status |
|---|---|---|
| I Free-tier first | One Worker + D1. Job work is bounded: a page of ≤ 125 records per step, CPU-budgeted and resumable. The relay makes 1 subrequest. ADIF parsing in the Worker is limited to one bounded page (see Complexity Tracking). | Pass, justified |
| II Portable | `QRZ_KEY_SECRET` is an optional secret set by `npm run setup`. Without it, only device keys are offered. The User-Agent is built from installation data (club callsign), not code. QRZ is an optional, member-chosen third-party service, not one run by the authors. | Pass |
| III Contests are data | No contest-specific code. Pulled contacts go through the same scoring store. | Pass |
| IV Server-authoritative scoring | Credits are computed on the server from stored contacts. The browser preview is only a preview. Golden test: pull = upload. | Pass |
| V Frozen results | Edits and deletions affect only schemes open for uploads. Published results and closed schemes are untouched (FR-008e, US4-6). | Pass |
| VI Shared foundations | The QRZ client and the AES-GCM seal go into radio-kit v0.9.0; ADIF parsing is reused from kit. | Pass (needs a kit release) |
| VII Security and privacy | Keys are sealed with AES-GCM; device keys are never stored (salted hash only, for duplicates). The relay is same-origin, needs a session and is rate-limited. No raw ADIF is stored, and keys are never logged (FR-003/004/017). | Pass |
| VIII Test-first | No rules-engine change. Workers-pool, web and e2e tests listed above; a golden equivalence test. | Pass |
| IX Accessible | Uses existing upload and account components, keyboard and 320 px tested, axe. | Pass |

Post-design re-check (after data-model and contracts): no new violations. The `qrz_records` writes
are counted in FREE_TIER_BUDGET.md. Exclusions reuse the existing replace mechanism rather than a
new deletion path.

## Project Structure

### Documentation (this feature)

```text
specs/032-qrz-logbook-sync/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── qrz-api.md      # outgoing: what the site sends to QRZ and how replies are read
│   ├── http.md         # the site's new endpoints
│   ├── job.md          # the qrz scheduled job
│   ├── ui.md           # upload panel and account section
│   └── cli.md          # admin commands
└── tasks.md            # /speckit-tasks
```

### Source Code

```text
radio-kit (v0.9.0)
├── src/qrz/              # buildFetchOptions, qrzFetch, decodeReply, QrzError classes, userAgent
└── src/auth/seal.ts      # sealSecret / openSecret (AES-GCM, WebCrypto)

migrations/0022_qrz.sql

apps/worker/src/qrz/
├── links.ts              # add, remove, move, list, keyHash, limits per callsign
├── pull.ts               # one page: decode → parse → split by station → scoring store → record links
├── changes.ts            # edits and deletions: exclude old contacts, queue entrant re-score
├── job.ts                # the 'qrz' scheduled job (due keys, fetch ≤2, process to budget)
└── keys.ts               # seal/open with QRZ_KEY_SECRET, rotation
apps/worker/src/http/routes/qrz.ts      # /me/qrz/* routes (relay, links, link records, pull now)
apps/worker/src/refdata/{jobs.ts,registry.ts}   # schedule + handler
packages/refdata/src/types.ts           # JobName gains 'qrz'
apps/worker/src/entrants/{deletion.ts,aliases.ts,export.ts}  # delete links; pause on revoke; export metadata
apps/worker/src/organisers/attention.ts # qrz-overdue, qrz-refused items
scripts/admin/qrz.ts                    # qrz status, qrz rotate-secret
scripts/ops/{setup-steps.ts,doctor-checks.ts}   # QRZ_KEY_SECRET
apps/web/src/upload/qrz/                # QrzPanel, device-keys store, pull loop, preview glue
apps/web/src/pages/{Upload.tsx,Account.tsx}
docs/OPERATIONS.md, docs/INSTALL.md, docs/FREE_TIER_BUDGET.md, docs/decisions/0035-qrz-logbook-sync.md
```

**Structure Decision**: as for every feature so far: the Worker, the SPA and the scripts in this
monorepo, with generic parts in radio-kit (constitution VI).

## Complexity Tracking

| Item | Why needed | Simpler alternative rejected because |
|---|---|---|
| ADIF parsed in the Worker (stored keys) | The daily pull runs with no browser present (US2). | Device-only pulls already parse in the browser. The job parses one bounded page (≤ 125 records, a few KB) per step under a CPU budget, never an unbounded file. That meets Principle I's intent and is measured by `npm run bench`. |
| A relay endpoint calling an outside service | QRZ does not answer cross-origin browser requests (research R2). | Direct browser calls fail CORS. The relay forwards exactly one FETCH and stores nothing. |
| A Worker secret for sealing | FR-004 needs keys encrypted at rest. | Storing keys in plain text, or under a key in the database, defeats the point. |
