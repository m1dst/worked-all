# Implementation Plan: Download my log as ADIF

**Branch**: `035-adif-log-download` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/035-adif-log-download/spec.md`

## Summary

A signed-in entrant downloads every stored contact as one ADIF file, built in their browser.

- **radio-kit** gains a pure ADIF writer (`adifField`, `adifHeader`, `qsoToAdif`), tested by reading
  its output back with `parseAdif`. This was the owner's decision on 2026-12-15. It ships in the kit's
  next tag, which the owner approves. It shipped as v0.11.0, because v0.10.0 was tagged first.
- **The Worker** starts a download and serves its pages:
  - Starting (`POST /me/contacts/download`) checks the switch, the daily guard and a limit of 3 an hour
    per entrant, then records a `contact_downloads` row and an audit entry.
  - Each page is up to 1,000 contacts, keyset-paged on `(qso_at, fingerprint)` over the existing
    index, as raw arrays, frozen at the start time.
  - Every page re-checks the switch and adds its rows read to a new `usage_daily.download_rows`. That
    counter stops downloads at 1 M rows a day.
- **The web app** loads the download runner only on click. The runner turns each page into ADIF text
  as it arrives, shows progress by date, and saves one Blob only once every page has arrived.
- **Organisers** switch downloads off and on with a reason, from a new section on the Organiser page,
  which also shows today's downloads and rows read.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, and the site's supported browsers.

**Primary Dependencies**:

- `@sdarc/radio-kit`, moving from v0.9.0 to its next tag, for `./adif` (writer and parser) and
  `./auth` (`consumeLimit`).
- No new packages.

**Storage**: D1 migration `0023_contact_downloads.sql`:

- a new `contact_downloads` table;
- `usage_daily.download_rows`;
- the setting `downloads.contacts`, where missing means on.

The migration is additive, with a rollback note (data-model.md).

**Testing**:

- Kit: Vitest unit and round-trip tests over the kit's fixtures, plus a bench case.
- Worker (Workers pool):
  - start, paging, ties, the `as_of` freeze;
  - ownership, the switch mid-download, the limit and the daily guard;
  - audit rows, the organiser route, the prune.
- Web: the runner (pages → text, failure saves nothing, stop), plus the account and organiser
  sections.
- Playwright: the full download, the re-upload round trip (SC-003), the switch, and axe at 320 px.
- Bench: page CPU, and a 100k download.

**Target Platform**: a Cloudflare Worker with D1 and static assets on the Free plan, plus the React SPA.

**Project Type**: a web application (Worker API and React SPA) in the existing monorepo, plus the
sibling radio-kit repository.

**Performance Goals** (measured 2026-12-15, T037):

- A page of 1,000 contacts takes ≤ 8 ms CPU cold. Measured: 1 ms median, 2 ms max.
- A full 100k download is about 101 requests and about 100k rows read. Measured: 100 pages plus the
  start, 100,099 rows counted, 1.1 s locally.
- Writing the file takes under 0.3 s for 100k contacts in the browser. Measured: 250 ms in workerd,
  340 ms in Node.
- SC-001: 5k contacts in under 10 s, 100k in under 2 min.
- Main bundle: 149.5 KB before, 149.6 KB after. The account section is lazy, and the runner and writer
  are their own chunks.

**Constraints**:

- 10 ms CPU and 50 queries per request.
- 5 M rows read a day, with downloads capped at 1 M.
- The main bundle stays under 150 KB.
- CSP: no inline script or style.
- Only the entrant's own contacts are ever returned.

**Scale/Scope**: the live site has about 20 active entrants with up to a few thousand contacts each.
The design holds for the site's maximum log of 100,000 contacts.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | Heavy work (writing ADIF) is in the browser. Every request is bounded: 1,000 rows, about 4 statements. Reads are capped at 1 M a day for downloads, with a per-entrant hourly limit. No new Cloudflare product. | Pass |
| II. Portable deployments | No club-specific values. `PROGRAMID` is the product name. The switch is installation data. | Pass |
| III. Contests are data | No contest-specific code. Custom values are written generically from `custom_json`. | Pass |
| IV. Deterministic scoring | Read-only. No score, credit or contact changes. | Pass |
| V. Published results frozen | Untouched. | Pass |
| VI. Shared foundations | The radio-generic writer goes in radio-kit next to the parser (owner decision). Worked All only maps its rows. | Pass |
| VII. Security and privacy | Own contacts only: the download id is bound to the session's player and expires after 30 min. Same-origin start. Audited starts and switch changes. No other entrant's data. | Pass |
| VIII. Test-first | Failing kit round-trip tests and Worker paging and authorisation tests come before the code. | Pass |
| IX. Accessible, on-brand | Live-region progress, a `<progress>` element, a confirm dialog for the switch, axe at 320 px, tokens only. | Pass |
| Engineering constraints | One additive migration with a rollback note, additive `/api/v1/` routes and fields, ADR-0037, and a kit tag approved by the owner. | Pass |

**Post-design re-check (after Phase 1)**: all pass. Steps that need the owner at the time:

- merging the kit change and **tagging radio-kit v0.11.0**;
- moving Worked All's kit pin;
- merging Worked All, which deploys and applies migration 0023.

## Project Structure

### Documentation (this feature)

```text
specs/035-adif-log-download/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R10
├── data-model.md        # Phase 1: migration, setting, audit, mapping
├── quickstart.md        # Phase 1: how to check it
├── contracts/
│   ├── http.md          # start, page, organiser switch, /me and /organiser fields
│   ├── kit.md           # radio-kit ADIF writer
│   └── ui.md            # account and organiser sections, wording
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code

```text
../radio-kit/
  src/adif/write.ts                 # adifField, adifHeader, qsoToAdif (pure)
  src/adif/index.ts                 # export * from './write.js'
  src/adif/write.test.ts            # unit, byte lengths, round trip over fixtures
  bench/adif-write.bench.ts
  CHANGELOG.md                      # under the next version

migrations/0023_contact_downloads.sql

apps/worker/src/downloads/contacts.ts       # start, page query, cursor, guard, switch read/write stmts
apps/worker/src/http/routes/downloads.ts    # POST /me/contacts/download, GET …/:id, organiser switch
apps/worker/src/identity.ts                 # LIMITS.contactDownload
apps/worker/src/scoring/limits.ts           # DOWNLOAD_PAGE_ROWS, DOWNLOAD_ROWS_PER_DAY
apps/worker/src/entrants/account.ts         # contactDownloads on /me
apps/worker/src/http/routes/organiser.ts    # contactDownloads on /organiser overview
apps/worker/src/refdata/prune.ts            # prune contact_downloads > 30 days
apps/worker/test/downloads/contacts.test.ts
apps/worker/bench/contact-download.bench-test.ts

apps/web/src/download/run.ts                # lazy: fetch pages → qsoToAdif → Blob → save
apps/web/src/download/ContactDownload.tsx   # account sub-section (button, progress, messages)
apps/web/src/download/run.test.ts
apps/web/src/pages/Account.tsx              # mounts ContactDownload in "Your data"
apps/web/src/organiser/ContactDownloadsSection.tsx
apps/web/src/pages/Organiser.tsx

tests/e2e/contact-download.spec.ts
docs/decisions/0037-contact-downloads.md
docs/FREE_TIER_BUDGET.md (035 section), docs/OPERATIONS.md (switch), docs/TRACEABILITY.md
```

**Structure Decision**: the existing layout. Radio-generic text formatting is in the kit, while
paging, guards and the switch are in a new Worker `downloads/` module. The web runner is its own
lazily loaded module, so the kit writer never enters the main bundle.

**Order of work**:

1. Kit writer and tests (kit PR).
2. Worker and migration, against a local kit link.
3. Web.
4. e2e and bench.
5. Owner approves the kit tag; move the pin.
6. Worked All PR.

The Worker part does not depend on the kit, so steps 2–3 can start before the tag.

**Numbering**: migration 0023 and ADR-0037 are the next free numbers. Renumber if another spec merges
first.

## Complexity Tracking

| Addition | Why needed | Simpler option rejected because |
|---|---|---|
| `contact_downloads` table | Pages must belong to a started download, or the hourly limit is bypassed by fetching pages directly. It also freezes `as_of` and gives organisers their counts. | A signed token needs a signing secret the site doesn't have (only `IP_HASH_SALT`). Per-page limits would count requests, not downloads. |
| `usage_daily.download_rows` | FR-017 needs a guard on reads, and the site only tracks writes | A ledger of all reads would mean instrumenting every route; capping this feature's spend is enough |
| A kit release | The writer belongs beside the parser for round-trip testing (owner decision) | Writing it in the web app was the owner's rejected alternative |
