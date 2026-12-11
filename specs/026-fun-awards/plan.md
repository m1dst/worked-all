# Implementation Plan: Unofficial Fun Awards and Certificates

**Branch**: `026-fun-awards` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/026-fun-awards/spec.md`

## Summary

Seventeen unofficial "fun" awards are worked out from a contest's stored contacts. They are given
in three places:
- with the results revision;
- on certificates marked "Unofficial";
- in a "Fun awards" section on the Results tab.

The design in brief:

- **Computed by the engine:** a new pure module, `rules-engine/src/fun/`, measures each kind from
  the contacts that count and their candidate credits. It uses the fields the engine already
  derives: country, CQ zone, locator distance, member status, IOTA, power, bonus label and letter
  points (research R1–R3). The engine gains `enrichFields` to derive fields a contest's own rules
  don't need.
- **Opt-in, outside the rules:** an organiser switches fun awards on per contest with `results fun`
  (audited) while the contest isn't final (R7). The constitution gains a PATCH clarification of
  Principle III (R12, the owner's Q1 = A).
- **Fixed with the results:** `buildRevision` works the fun awards out when finalising or
  correcting. They are stored per revision in `fun_award_results`, with one `kind = 'fun'`
  certificate per winner. `certificates` is rebuilt to allow the new kind (R5).
- **Organiser's computer only:** previewing and finalising run in the commands, never in a Worker
  request, because of the 10 ms CPU limit (R6).
- **Public pages:**
  - the results API carries `funAwards`;
  - `Results.tsx` shows the cards;
  - `Certificate.tsx` gains the fun variant;
  - a print-all page prints one certificate per A4 page (R8, R9).
- **Ties are shared** on the rounded figure, with no tie-break (R4).
- **Themed certificates:** every certificate takes a theme (tiles, bingo, outdoors, distance or
  classic) worked out from the contest's rules, never from its name (R13, owner request).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12

**Primary Dependencies**: no new packages.
- **radio-kit:** `distanceKm` and the DXCC lookup, through the engine's fields.
- **Engine:** `enrichQso` and the new `enrichFields`, `mapQso` (candidate credits with
  `multiplierLabel` and points), and the field registry.
- **Worker:** `buildRevision`, `writeRevision` and `publishRevision` (results), `rebuildEntrant`'s
  contact query, `newRef`.

**Storage**: D1, with migration `0013_fun_awards.sql`:
- new tables `fun_award_settings` and `fun_award_results`;
- `certificates` rebuilt to allow `kind = 'fun'`;
- the audit allow-list gains `results.fun`.

See [data-model.md](data-model.md).

**Testing**: Vitest.
- **rules-engine:** every kind's measure, data rule, "not given", ties, figure lines and
  determinism (synthetic contacts).
- **worker:** settings, preview with no writes, finalising stores the fun awards and certificates,
  a correction recomputes them, references carried across, verification, the results API, and the
  print-all route.
- **admin-node:** `results fun` options, refusals, output, exit codes and write classification.
- **web:** the Results section, the certificate variant and the print-all page.
- **Private data:** `scripts/admin/fun.real-data.node.test.ts` compares against
  `fun-reference.json` (R10).
- **Playwright with axe:** the Results section, a certificate and the print-all page.

**Target Platform**: the organiser's computer (Node) for previewing and finalising, against local
Miniflare or the live D1 through `openD1`. The site runs on Cloudflare Workers (Free plan).

**Project Type**: an engine module, worker results code, a CLI command and SPA pages, in the
existing monorepo.

**Performance Goals**:
- A preview of Scrabble 2026 (about 41,000 contacts, 21 entrants) runs in under 30 seconds against
  the live database, mostly reading.
- Pages add no extra request.

**Constraints**:
- **Free plan:** under 100 rows written per revision for fun awards. A preview writes nothing.
  Nothing runs in a request (constitution I).
- **Immutability:** final results are immutable, and fun awards change only through a correction
  (constitution V).
- **No contest-specific code:** the kinds are generic, and their data rules decide where each
  applies (constitution III).

**Scale/Scope**: 17 kinds, tens of entrants and up to about 50,000 contacts per contest.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|---|---|---|
| I. Free-tier first | No new product or binding. The work happens on the organiser's computer (R6). Under 100 extra rows per revision, and a preview writes nothing (R11). | ✅ |
| II. Portable | The kinds are generic. No club data is in code. The reference file stays in `data/private/`. | ✅ |
| III. Contests are data | No `if (contest…)` paths: each kind's data rule decides whether it applies (R3). Fun awards sit outside the rules document by the owner's decision, recorded as a PATCH clarification of Principle III (1.1.2) and ADR-0027 (R12). They change no score, place or official award. | ✅ (amended) |
| IV. Server-authoritative, deterministic | Computed by the pure engine from stored contacts, the rules snapshot and frozen reference data. Stable ordering by callsign, and ties on displayed values (R4). | ✅ |
| V. Frozen rules, reproducible results | Stored with the revision and never updated. A correction writes a new revision and keeps the earlier one's. Settings are refused once final (R7). | ✅ |
| VI. One copy | Distance and country come from the kit through the engine's existing fields. Nothing is copied. | ✅ |
| VII. Privacy | Uses only stored contacts and callsigns. Timing awards are published by the owner's decision (Q2 = A). No new personal data. | ✅ |
| VIII. Test-first | The engine and worker tests come before the code. The real-data comparison follows the 025 pattern. | ✅ |
| IX. Accessible | Cards and certificates use the club's look and are checked by axe in both schemes and at 320 px (FR-015). | ✅ |

**Post-design re-check (after Phase 1):** unchanged, all ✅. The design adds:
- two tables and a rebuilt CHECK;
- one write command;
- one public route;
- fields on three existing responses.

## Project Structure

### Documentation (this feature)

```text
specs/026-fun-awards/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── cli.md         # results fun; finalise output
│   └── http.md        # results, certificates, verify, fun-certificates, organiser contest
└── tasks.md           # /speckit-tasks
```

### Source Code (repository root)

```text
.specify/memory/constitution.md               # 1.1.2: Principle III clarification (R12)
docs/decisions/0027-unofficial-fun-awards.md  # ADR
migrations/0013_fun_awards.sql                # fun_award_settings, fun_award_results, certificates CHECK
packages/rules-engine/src/
├── enrich/enrich.ts         # + enrichFields(cc, eq, names)
└── fun/
    ├── kinds.ts             # the 17 kinds: id, label, lowerWins, data rule, figure
    ├── measure.ts           # per-entrant measures from counting contacts and credits
    └── index.ts             # funAwards(): rank, ties, runners-up, not-given reasons
apps/worker/src/
├── results/fun.ts           # load counting contacts per entrant; settings; preview
├── results/finalise.ts      # buildRevision/writeRevision: fun results and certificates
├── public/results.ts        # + funAwards in the revision response
├── public/certificates.ts   # + kind 'fun' (view, verify, contest list); + theme
├── public/theme.ts          # certificateTheme(contest) (R13)
├── http/routes/certificates.ts  # + GET /contests/:id/fun-certificates
├── http/routes/organiser-contests.ts  # + funAwards settings (read-only)
└── refdata/audit.ts         # + 'results.fun'
scripts/results/commands.ts  # + fun (preview, on/off); awards and finalise summaries
scripts/admin/{dispatch,help}.ts  # write classification and help
apps/web/src/
├── pages/Results.tsx        # Fun awards section
├── pages/Certificate.tsx    # fun variant
├── pages/CertificateArt.tsx   # theme artwork (print-all page in Certificate.tsx)
├── pages/OrganiserContest.tsx # read-only settings line
└── styles                   # fun card styles (club look)
packages/rules-engine/test/unit/fun/*.test.ts
apps/worker/test/fun/*.test.ts
scripts/results/fun.test.ts
scripts/admin/fun.real-data.node.test.ts   # private data only
apps/web/src/pages/results-fun.test.tsx
tests/e2e/fun-awards.spec.ts
docs/results.md (+ fun awards), docs/OPERATIONS.md (+ giving fun awards), docs/TRACEABILITY.md
```

**Structure Decision**: this extends the existing monorepo with no new package.
- The measures live in the engine beside `score/`, because they are results computed from contacts.
- The worker part sits in `results/`, beside finalising, which calls it.
- The command extends the existing `results` group.

## Complexity Tracking

| Item | Why it's needed | Simpler alternative rejected because |
|---|---|---|
| Awards outside the rules document (Principle III clarification) | Scrabble 2026's rules are frozen, and the owner wants fun awards for it (Q1 = A) | Declaring them in rules documents would exclude every contest already published, including the first use |
| Rebuilding `certificates` for a new kind | One verification route and one reference space for all certificates | A separate table splits verification and reference uniqueness |
