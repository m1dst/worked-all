# Implementation Plan: Country Flags

**Branch**: `028-country-flags` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/028-country-flags/spec.md`

## Summary

Small flags appear beside country names (the entrant grid, "What you need next", a new list on
the rules page, a Country column in My contacts and the upload preview) and beside entrants'
callsigns (leaderboards, results, entrant pages, Hall of Fame site winners). Certificates and the
progress map stay as they are.

The design in brief:

- **The pictures:** flag-icons' MIT designs, rasterised once to 32 × 24 PNGs (median 560 bytes,
  largest 2.1 KB) by a generator in radio-kit and committed there (R1). The placeholder is a white
  box with a grey cross (R3).
- **Which flag for which entity:** a hand-maintained table in a new radio-kit module,
  `@sdarc/radio-kit/flags`, keyed by the country file's primary prefix, so the WAE-only entities are
  covered. Borrowed flags give a reason. Northern Ireland shows the Union flag (owner). A test pins
  completeness against a committed entity snapshot, and Worked All's import and `doctor` report any
  entity a new country file adds (R2, R4).
- **Served as static files:** a few lines in the Vite config copy the PNGs to `/flags/<code>.png`.
  Cloudflare serves them without running the Worker, cached for a week. Pages fetch only the flags
  they show, lazily (R5).
- **Shown as decoration:** one `Flag` component, a 16 × 12 `<img alt="">` with a token-coloured
  edge, so screen readers read each name and callsign once and nothing shifts. The API sends only
  codes, so the table never reaches the browser's main bundle (R6).
- **Entrant flags without extra reads:** each entry stores its home entity (`entries.home_entity`,
  migration 0016). It is written by the single score writer in the batch it already sends, and read
  through joins the pages already make. A dry-run-first admin command backfills existing entries (R7).
- **Country lists:** the Worker adds `flag` to the items it already returns when the contest counts
  countries, plus a `countries` list on the rules response. My contacts rows gain a `country`. The
  upload preview computes its Country column in its own lazy chunk (R8, R9).
- **Fresh after the deploy:** cached public responses fold in a code format constant, bumped by this
  feature, so pages cached before the deploy are rebuilt with flags (R13).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12; the site's supported browsers.

**Primary Dependencies**:
- **radio-kit v0.6.0**: new module `flags` (table, snapshot, PNGs, functions), released with the
  owner's approval. It uses the existing `dxcc` (`lookup`, `CountryTable`) and `image`
  (`inspectRaster` in its tests).
- **radio-kit dev dependencies (generator only)**: `flag-icons` 7.8.0 (MIT, the source SVGs) and
  `@resvg/resvg-js` (repeatable rasterising). Neither ships in either site. Justified in R1.
- **Worked All**: no new packages.

**Storage**: D1 migration `0016_entry_home_entity.sql` adds a nullable `entries.home_entity`. No
other schema change. See [data-model.md](data-model.md).

**Testing**:
- Vitest: radio-kit table and picture invariants; Worker integration in workerd with D1 (score
  writes, statement counts unchanged, response fields); web components (jsdom); the backfill command
  in admin-node.
- Playwright e2e with axe, desktop and phone, including 320 px.
- The existing contrast tests for the new `--wa-flag-edge` token.

**Target Platform**: Cloudflare Worker + D1 + static assets (Free plan); the React web app.

**Project Type**: web application (Worker API + React SPA) in the existing monorepo, plus radio-kit.

**Performance Goals**:
- no added D1 statement on any page;
- My contacts' 100 lookups and a score write's one lookup take microseconds;
- the first visit to a 200-row leaderboard adds at most 50 KB, and a repeat visit adds nothing.

**Constraints**:
- 10 ms CPU and 50 queries per request; Worker requests not spent on flags (static assets);
- main web chunk ≤ 150 KB (149.0 KB today, so about 1 KB of room);
- page CSP unchanged (`img-src 'self' data:`); no request to another site.

**Scale/Scope**: about 350 entities; 278 designs (about 230 used); leaderboards up to ~200 rows; a club
of tens to hundreds of entrants.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | No new service. Flags are static files served without the Worker. No added D1 statement on reads; one small `UPDATE` in existing score-write batches (R7, R10). | Pass |
| II. Portable deployments | Nothing club-specific. Flags and the table are generic; nothing to configure. | Pass |
| III. Contests are data | Rules documents untouched; the rules page *shows* the valid set the rules already define. | Pass |
| IV. Server-authoritative scoring | No scoring change; `home_entity` is display data written beside scores. | Pass |
| V. Published results frozen | Revisions and certificates unchanged; flags are joined when a response is built, as avatars are (027). | Pass |
| VI. Shared foundations | Table, pictures and helpers in radio-kit (`flags`, v0.6.0); Worked All keeps only display code. | Pass (kit release needs the owner's approval) |
| VII. Security and privacy | No new input. Pictures are fixed files checked by `inspectRaster` in kit tests; no personal data added; the backfill is an audited organiser command. | Pass |
| VIII. Test-first, proven | Failing tests first for the table invariants, the score-write column, response fields and statement counts, and the pages; e2e with axe. | Pass |
| IX. Accessible, on-brand | Flags are decorative (`alt=""`) beside unchanged text; fixed size; the edge colour is a token with contrast tests; no colour-only meaning; works at 320 px. | Pass |
| Engineering constraints | Bundled third-party designs under MIT with the licence shipped (R12); two dev-only kit dependencies justified (R1); additive `/api/v1/` fields; one forward-only migration with a rollback note. | Pass |

**Post-design re-check (after Phase 1)**: all pass. Two steps need the owner at the time: tagging
radio-kit v0.6.0, and running the backfill on the live site.

## Project Structure

### Documentation (this feature)

```text
specs/028-country-flags/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R13
├── data-model.md        # Phase 1: column, kit module, component, API additions
├── quickstart.md        # Phase 1: how to check it
├── contracts/
│   ├── http.md          # changed responses, static files
│   └── cli.md           # entrants home-countries; import and doctor output; kit scripts
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
../radio-kit/
├── src/flags/
│   ├── index.ts                        # flagForEntity, flagForCallsign, unmappedEntities, FlagCode
│   ├── table.ts                        # ENTITY_FLAGS (prefix → flag, why)
│   ├── entities.snapshot.json          # entity list from an AD1C file (tests only)
│   ├── png/<code>.png                  # 32 × 24 pictures, generated
│   ├── LICENSE-flag-icons.txt
│   └── flags.test.ts
├── scripts/flags-snapshot.ts, flags-render.ts
└── package.json                        # exports ./flags and ./flags/png/*; scripts; dev deps

migrations/0016_entry_home_entity.sql

apps/worker/src/
├── scoring/finish.ts                   # writeScoresStmts: + UPDATE entries.home_entity
├── rerun/run.ts                        # statement count per step + 1
├── public/cache.ts                     # PUBLIC_VIEWS_FORMAT in the cache version (R13)
├── public/boards.ts, entrant.ts, results.ts, hall-of-fame.ts   # flag from entries
├── public/contest.ts (rules)           # countries list
├── scoring/contacts.ts                 # My contacts: country per row
├── refdata/ (import report)            # unmapped entities line
└── entrants/home-countries.ts          # backfill, shared by the command and tests

apps/worker/test/flags/                 # integration tests

apps/web/
├── vite.config.ts                      # copy flags + licence; dev middleware
├── public/_headers                     # /flags/* cache
└── src/
    ├── frame/Flag.tsx                  # the component
    ├── public/grid.tsx                 # grid rows
    ├── pages/Entrant.tsx, Leaderboard.tsx, Results.tsx, HallOfFame.tsx, MyContacts.tsx, Upload.tsx
    ├── public/rules-view.tsx (or Contest rules page)   # countries list
    ├── upload/preview.ts               # country on custom-needs contacts (lazy chunk)
    └── theme.css, styles.css, contrast.test.ts         # --wa-flag-edge, .flag

scripts/entrants/commands.ts, scripts/admin/help.ts     # entrants home-countries
scripts/doctor (flags line)

tests/e2e/flags.spec.ts
docs/FREE_TIER_BUDGET.md, docs/TRACEABILITY.md, README.md (bundled material), Help page note
```

**Structure Decision**: the existing monorepo layout. Generic parts (table, pictures, lookup
helpers) go in radio-kit, because War Machines can use them too (Principle VI). Worked All adds one
display component, API fields, one column and a backfill command.

## Complexity Tracking

No constitution violations to justify.
