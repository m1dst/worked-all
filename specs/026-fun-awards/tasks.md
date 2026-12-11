# Tasks: Unofficial Fun Awards and Certificates

**Input**: Design documents from `specs/026-fun-awards/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/cli.md, contracts/http.md,
quickstart.md

**Tests**: test-first (constitution VIII). Each module's tests are written first and fail before the
code. Committed tests use only synthetic callsigns. The private Scrabble 2026 data is used only by
the real-data test (T034), which is skipped when that data isn't present.

**Synthetic data**:
- **Engine tests** build `EngineQso` contacts directly, one small set per kind. The contest is the
  compiled `contests/presets/__fixtures__/scrabble-2026` rules, which have monthly periods, letter
  values, bonuses and a members list.
- **Worker tests** use that fixture's entrants (G0TST, M0KYB, G4AND) and logs. Extra hand-written
  contacts give locators, IOTA, power and ties.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story (US1–US5) from spec.md

## Phase 1: Setup

- [X] T001 ADR `docs/decisions/0027-unofficial-fun-awards.md`. It records:
  - fun awards sit outside the rules document (constitution 1.1.2, Principle III; owner decision
    Q1 = A);
  - they are computed by the engine and stored per revision;
  - they share the `certificates` table as `kind = 'fun'`;
  - ties are compared on displayed values, with no tie-break;
  - they run only on the organiser's computer.

  It links research R1–R12.

## Phase 2: Foundational (blocks every story)

- [X] T002 Migration `migrations/0013_fun_awards.sql`, following data-model.md:
  - `fun_award_settings(contest_id TEXT PRIMARY KEY REFERENCES contests(id), enabled INTEGER NOT NULL CHECK (enabled IN (0,1)), left_out_json TEXT NOT NULL DEFAULT '[]', set_by TEXT NOT NULL, set_at INTEGER NOT NULL, reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 500))`;
  - `fun_award_results(contest_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 10), kind TEXT NOT NULL, seq INTEGER NOT NULL, player_id INTEGER NOT NULL, callsign TEXT NOT NULL, measure REAL NOT NULL, figure TEXT NOT NULL CHECK (length(figure) BETWEEN 1 AND 120), joint INTEGER NOT NULL CHECK (joint IN (0,1)), PRIMARY KEY (contest_id, revision, kind, seq)) WITHOUT ROWID`;
  - rebuild `certificates` with `kind IN ('award','participation','fun')`, following
    `0010_organisers.sql`: create the new table, `INSERT … SELECT`, drop, rename, then recreate
    `certificates_entrant`.

  Failing test first: `apps/worker/test/migration-0013.test.ts`. It checks that:
  - existing certificates survive with the same refs;
  - `'fun'` is accepted and other kinds are refused;
  - both new tables' CHECKs hold.

  Add both tables to `TABLES` in `apps/worker/test/helpers.ts` and to the expected list in
  `apps/worker/test/migration.test.ts`. Run `npm run check:migrations`.
- [X] T003 [P] Add `results.fun` to `AUDIT_ACTIONS` in `apps/worker/src/refdata/audit.ts`, with a
  case in `apps/worker/test/audit.test.ts`.
- [X] T004 Failing test, then the code: `enrichFields(cc, eq, names)` in
  `packages/rules-engine/src/enrich/enrich.ts`, exported from the engine's index.
  - **Behaviour:** it derives the named fields with the same `Enricher` that `enrichQso` uses, so
    the values for fields in `cc.needs` are identical. It is pure.
  - **Test:** `packages/rules-engine/test/unit/enrich-fields.test.ts` covers `cqZone`, `iota`,
    `txPower`, `isMember`, `distanceKm` and `distanceApprox` on a contest that doesn't need them,
    and that `enrichQso`'s output is unchanged.
- [X] T005 Failing tests `packages/rules-engine/test/unit/fun/kinds.test.ts` for the closed list in
  research R3:
  - **The list:** 17 kinds in spec order, with ids `grinder`, `sniper`, `long-hauler`,
    `globetrotter`, `never-off-air`, `lucky-charm`, `night-owl`, `marathon`, `iron-streak`,
    `band-hopper`, `mode-master`, `zone-ranger`, `grid-collector`, `island-hopper`,
    `miles-per-watt`, `club-spirit` and `wordsmith`.
  - **Labels:** "THE GRINDER", "THE SNIPER", "THE LONG HAULER", "THE GLOBETROTTER",
    "NEVER OFF AIR", "LUCKY CHARM", "NIGHT OWL", "THE MARATHON", "IRON STREAK", "BAND HOPPER",
    "MODE MASTER", "ZONE RANGER", "GRID COLLECTOR", "ISLAND HOPPER", "MILES PER WATT",
    "CLUB SPIRIT" and "WORDSMITH".
  - **Direction:** only `sniper` has `lowerWins`.
  - **Figure templates (research R4), with English thousands separators.** For example:
    - `figure('grinder', 18534)` is "18,534 QSOs";
    - the Sniper with 11 months and 114 QSOs is "11 scoring months from just 114 QSOs";
    - the Long Hauler with 19159 km to New Zealand is "19,159 km to New Zealand", or "19,159 km"
      with no country;
    - the Marathon on 2026-03-28 is "1,007 QSOs on 28 March".
- [X] T006 Implement `packages/rules-engine/src/fun/kinds.ts` to pass T005.

**Checkpoint**: the storage, audit action, extra fields and kind list are ready.

## Phase 3: User Story 1 — Preview the fun awards (P1) 🎯 MVP

**Goal**: `results fun <contest>` lists each kind's winner or joint winners, figure and runner-up,
or the reason it isn't given, and writes nothing.

**Independent Test**: preview the fixture contest in judging. All applicable kinds are listed and
every table digest is unchanged.

### Tests for User Story 1

- [X] T007 [P] [US1] Failing tests `packages/rules-engine/test/unit/fun/measure.test.ts`, with one
  synthetic contact set per kind (research R3):
  - **Counting contacts:** a contact with no candidate credit doesn't count, and a contact
    credited on two boards counts once.
  - **Measures:**
    - Grinder counts contacts.
    - Never Off Air counts distinct UTC dates; a contact at 23:59 and one at 00:01 are two dates.
    - Night Owl counts 00:00–04:59 and leaves out 05:00.
    - Marathon takes the best single date, and records that date as the earliest of equal days.
    - Iron Streak finds the longest run of consecutive dates, across a month boundary.
    - Band Hopper counts distinct bands.
    - Mode Master counts submode where logged, otherwise mode, so FT8 and FT4 are two.
    - Zone Ranger counts distinct `cqZone`, and Globetrotter distinct `country`; unplaced calls
      are skipped.
    - Grid Collector counts distinct upper-cased `grid4`.
    - Island Hopper counts distinct `iota`.
    - Long Hauler takes the best `distanceKm` with `distanceApprox` false only, and records that
      contact's `countryName`.
    - Miles per Watt takes the best km/W where `txPower` is above 0 and the distance comes from
      two locators.
    - Club Spirit counts `isMember` contacts, never the entrant's own base callsign.
    - Lucky Charm is the share of contacts with a `multiplierLabel` credit, and is undefined below
      20 contacts.
    - Wordsmith takes the best single credit's points on a letter-value board, bonus included: 16
      letter points on a treble gives 48.
    - Sniper takes scoring periods (with a counting contact) and contacts.
- [X] T008 [P] [US1] Failing tests `packages/rules-engine/test/unit/fun/fun-awards.test.ts` for
  `funAwards(cc, entrants, kinds)`:
  - **Ranking and rounding:** highest wins, and the Sniper lowest. Values are compared after
    rounding, so 19,159.4 km and 19,158.6 km tie.
  - **Ties and order:** equal values are joint winners ordered by callsign, and runners-up are
    the next distinct value.
  - **Sniper:** compares only entrants with the most scoring periods.
  - **Not given:** a kind whose data rule fails, or where every measure is 0, is not given, with
    the reason. Examples:
    - no `iota` on any contact;
    - no members list (Club Spirit);
    - no letter-value board (Wordsmith);
    - no bonuses (Lucky Charm);
    - no periodic board (Sniper);
    - no two-locator distance.
  - **Left out:** kinds left out are absent.
  - **Determinism:** shuffling the input order of entrants and contacts gives byte-identical
    output (canonical JSON).
- [X] T009 [P] [US1] Failing tests `apps/worker/test/fun/preview.test.ts` for
  `funPreview(db, refStore, contestId)` in `apps/worker/src/results/fun.ts`:
  - **Contacts:** loads each scoring entrant's contacts in the window, without contact exclusions,
    using the same query as `rebuildEntrant`.
  - **Entrants:** skips entrants that are deleted, withdrawn or wholly disqualified. A
    board-only disqualification still counts.
  - **Reference data:** uses the contest's frozen reference-data versions.
  - **Output:** returns `FunPreview` (data-model.md), with settings `{enabled, leftOut}`, or
    `{enabled:false}` when there is no settings row; the preview is computed even when fun awards
    are off.
  - **No writes:** every table digest is unchanged.
  - **Refusals:** a contest with no scoring entrants, or that doesn't exist.
- [X] T010 [P] [US1] Failing tests `scripts/results/fun.test.ts` for the preview's
  command-line behaviour (contracts/cli.md):
  - text with one line per kind, in order, showing joint winners and runners-up;
  - `--json` gives the `FunPreview` object;
  - exit codes 0, 1 and 2;
  - `writes()` is false for a bare `results fun`, even with `--live`.

### Implementation for User Story 1

- [X] T011 [US1] Implement `packages/rules-engine/src/fun/measure.ts` (per-entrant measures from
  counting contacts and credits, using `enrichFields`) to pass T007.
- [X] T012 [US1] Implement `packages/rules-engine/src/fun/index.ts`, with `funAwards()` and the
  exported types, to pass T008. Export it from the engine's index. Run the rules-engine browser and
  workers test projects too, to confirm the module stays pure.
- [X] T013 [US1] Implement `funPreview` and `funSettings(db, contestId)` in
  `apps/worker/src/results/fun.ts` to pass T009. Reuse `rebuildEntrant`'s contact query and
  `compiledFrom` (export a shared helper from `apps/worker/src/scoring/rebuild.ts` rather than
  copying it).
- [X] T014 [US1] Add `fun` (preview) to `scripts/results/commands.ts`: the usage line, the text and
  JSON output and the exit codes. Wire it in `scripts/admin/dispatch.ts`, so `writes()` is true only
  with `on` or `off`, and in `scripts/admin/help.ts`. Pass T010.

**Checkpoint**: the MVP. Stop and preview Scrabble 2026 locally with the private data (T034) before
the storage code.

## Phase 4: User Story 2 — Fixed when the results are finalised (P1)

**Goal**: finalising or correcting a contest with fun awards on stores them with the revision, and
they never change by themselves.

**Independent Test**: on the fixture:
1. switch on, finalise, and confirm the stored results equal the preview;
2. change reference data and rebuild: nothing changes;
3. disallow the Long Hauler's contact and correct: revision 2 differs and revision 1 is kept.

### Tests for User Story 2

- [X] T015 [P] [US2] Failing tests `apps/worker/test/fun/settings.test.ts` for
  `setFunAwards(db, {contestId, enabled, leftOut, actor, reason, now})`:
  - **Writes:** the settings row and one `results.fun` audit row `{enabled, leftOut, before}`.
  - **Replacing:** a second call replaces the first.
  - **Validation:** unknown kind ids are refused.
  - **Contest state:** refused for a final contest ("Fun awards are fixed with the results;
    publish a correction to recompute them.") and for a draft. Allowed for published, open,
    closed and judging.
- [X] T016 [P] [US2] Failing tests `apps/worker/test/fun/finalise.test.ts`:
  - **Revision 1:** with fun awards on, `finalise` stores `fun_award_results` equal to the preview
    made just before, with `figure`, `measure`, `joint` and `seq` by callsign. These rows are
    invisible until `result_revisions` is published. An interrupted attempt's rows are cleaned up.
  - **Left out:** kinds left out aren't stored.
  - **Off:** with fun awards off, or no settings row, nothing is stored.
  - **Disallowed contacts:** a contact disallowed before finalising counts towards nothing.
  - **Frozen:** changing the country file or rebuilding after final changes no stored row.
  - **Corrections:** `correct` writes revision 2's fun awards, recomputed after a new
    disallowance. Revision 1's rows are unchanged.
  - **Write cost:** the fixture's fun rows written are counted, and asserted under 100 (FR-016).
- [X] T017 [P] [US2] Failing tests in `scripts/results/fun.test.ts` for `results fun on|off`:
  - `--leave-out` takes a list; an unknown id is a usage error that lists the valid ids;
  - `--reason` is required;
  - a final contest is refused with exit 1;
  - live confirmation is asked.

  Plus the finalise and correct summaries: "{n} fun award(s), {m} fun certificate(s)" and the JSON
  counts.

### Implementation for User Story 2

- [X] T018 [US2] Implement `setFunAwards` in `apps/worker/src/results/fun.ts` to pass T015.
- [X] T019 [US2] Extend `buildRevision` and `writeRevision` in `apps/worker/src/results/finalise.ts`:
  - `RevisionPlan.fun` holds the fun result rows, computed by `funAwards` with the revision's
    adjustments applied, only when the settings say on;
  - write them in the existing chunks, with delete-before-write for leftovers;
  - add the counts to the audit row's detail.

  Pass T016. Keep `apps/worker/test/results*.test.ts` green.
- [X] T020 [US2] Add `fun on|off` and the summaries to `scripts/results/commands.ts`, and include the
  fun preview in `results awards` output when fun awards are on. Pass T017.

**Checkpoint**: fun awards are stored with results revisions.

## Phase 5: User Story 3 — Print an unofficial certificate (P1)

**Goal**: one public, verifiable certificate per winner, marked "Unofficial", and a print-all page.

**Independent Test**: finalise the fixture; open a fun certificate and print-preview it as A4
landscape; verify its reference; open the print-all page.

### Tests for User Story 3

- [x] T021 [P] [US3] Failing tests `apps/worker/test/fun/certificates.test.ts`:
  - **Issuing:** finalising issues one `kind 'fun'` certificate per winner, joint winners
    included, with `award_id` set to the kind and `place` 1. Someone who wins three kinds gets
    three.
  - **Viewing:** `GET /api/v1/certificates/:ref` returns the fun shape (contracts/http.md) to
    anyone, signed in or not.
  - **Verifying:** `GET /api/v1/verify/:ref` gives `kind 'fun'`, `unofficial: true`, the label
    and the figure.
  - **Corrections:** a correction that keeps a winner carries the reference across. One that
    changes the winner supersedes the old reference, whose verification says it belongs to an
    earlier revision.
  - **Print-all:** `GET /api/v1/contests/:id/fun-certificates` lists the current revision's fun
    certificates in kind order. It returns 404 before final, and an empty list when fun awards
    are off.
  - **Privacy:** participation certificates stay private.
- [x] T022 [P] [US3] Failing tests in `apps/web/src/pages/certificate.test.tsx` (the print-all
  page's tests sit there too):
  - **The certificate:** the fun variant shows the label, callsign, figure, contest, results date,
    "Unofficial" and "Joint" when shared.
  - **Printing:** the print stylesheet sets A4 landscape.
  - **The print-all page:** renders every certificate with `break-after: page`, and a "Print all"
    button.
  - **Verifying:** the verify page shows "Unofficial fun award".

### Implementation for User Story 3

- [x] T023 [US3] `buildRevision`: add fun certificates to `wanted`, keyed by `certKey`, so carried
  references work as they do for awards. Extend `apps/worker/src/public/certificates.ts`
  (`certificateView`, `verifyView`) for `kind 'fun'` by joining `fun_award_results` for the label,
  figure and joint. Add `GET /contests/:id/fun-certificates` in
  `apps/worker/src/http/routes/certificates.ts`. Pass T021.
- [x] T024 [US3] Add the fun variant to `apps/web/src/pages/Certificate.tsx` (the club's look:
  dark-green card, gold label, "Unofficial" ribbon), and the new
  print-all page (`FunCertificates` in the same file) with its route. Put the styles in the web app's
  stylesheet, using the existing 021 tokens. Pass T022.

**Checkpoint**: fun certificates are printable and verifiable.

## Phase 6: User Story 4 — Fun awards on the Results tab (P2)

**Goal**: a "Fun awards" section after the official results on a final contest.

**Independent Test**: open a final fixture contest; check the cards, the note, both schemes and
320 px.

### Tests for User Story 4

- [x] T025 [P] [US4] Failing tests in `apps/worker/test/fun/results-api.test.ts`:
  - `GET /api/v1/contests/:id/results` includes `funAwards` (contracts/http.md), in kind order with
    winners by callsign;
  - `/results/revisions/1` shows revision 1's after a correction;
  - there is no `funAwards` before final, and an empty array when fun awards are off.
- [x] T026 [P] [US4] Failing tests `apps/web/src/pages/results-fun.test.tsx`:
  - **The section:** a "Fun awards" heading after the official podiums, with one card per award
    (label, callsign or callsigns joined with " and ", figure) and each card linking to its
    certificate.
  - **The note:** "Unofficial: for fun; these don't affect the results."
  - **When absent:** no section when the array is empty.

### Implementation for User Story 4

- [x] T027 [US4] Add `funAwards` to the revision response in `apps/worker/src/public/results.ts`,
  in the same cached read. Pass T025.
- [x] T028 [US4] Add the "Fun awards" section to `apps/web/src/pages/Results.tsx`, with the card
  styles: a grid with one column below 600 px, the 021 tokens, and contrast checked (the site is light only,
  021). Pass T026.

**Checkpoint**: fun awards are visible on the site.

## Phase 7: User Story 5 — Choose which fun awards a contest gives (P3)

**Goal**: leave kinds out with a reason, and see the settings on the organiser's contest page.

**Independent Test**: switch on with two kinds left out; preview and finalise; those two are absent;
the audit row is present; the organiser page shows the settings read-only.

- [x] T029 [P] [US5] Failing tests:
  - **Worker:** `GET /api/v1/organiser/contests/:id` gains `funAwards: {enabled, leftOut} | null`,
    covered in `apps/worker/test/organisers/` (the existing organiser contest test file).
  - **Web:** `OrganiserContest` shows "Fun awards: on (all 17)", "on (15; left out: Night Owl,
    The Marathon)" or "off", with the `results fun` command to change it. Add this to the existing
    organiser page test.
  - **End to end through the worker:** leave out two kinds, preview, finalise, and confirm they
    are absent from the results and certificates. Add this to `apps/worker/test/fun/finalise.test.ts`.
- [x] T030 [US5] Implement the organiser response field in
  `apps/worker/src/http/routes/organiser-contests.ts` and the read-only line in
  `apps/web/src/pages/OrganiserContest.tsx`. Pass T029.

**Checkpoint**: every story is complete.

## Phase 7b: User Story 6 — Certificates that match the contest's theme (P2)

**Goal**: every certificate is drawn in its contest's theme: tiles, bingo, outdoors, distance or
classic (research R13).

**Independent Test**: finalise a letter-value contest, a bingo contest and a plain contest. Each
one's award, participation and fun certificates show their theme and print on one A4 page.

- [x] T036 [P] [US6] Failing tests `apps/worker/test/fun/theme.test.ts` for `certificateTheme(contest)`:
  - **Presets:** the committed `scrabble-2026` preset gives `tiles` with its letter table,
    `bingo-2028` gives `bingo`, `parks-peaks-2028` gives `outdoors`, `kilometre-2028` gives
    `distance`, and `monthly-2028` gives `classic`.
  - **Order:** a contest matching both letter values and distance gives `tiles`.
  - **Responses:** `/certificates/:ref` and the print-all list carry `theme`, and `tiles` when the
    theme is tiles. The verification page shows text only.
- [x] T037 [P] [US6] Failing tests in `apps/web/src/pages/certificate.test.tsx`:
  - **Classes:** each theme renders its class (`certificate--tiles` and so on).
  - **Tiles:** the theme shows the callsign through `CallsignTiles` with the values, plus the
    plain callsign for screen readers.
  - **Unofficial:** shown on a fun certificate in every theme.
  - **Classic:** unchanged for the classic theme.
- [x] T038 [US6] Implement `apps/worker/src/public/theme.ts` and add `theme` to the certificate
  responses. Pass T036.
- [x] T039 [US6] Implement the five themes in `apps/web/src/pages/Certificate.tsx` and the
  stylesheet, with CSS and inline SVG only and no images:
  - **tiles:** a rack border, tiles in the corners, and the fun label in tiles;
  - **bingo:** a card grid and a ball;
  - **outdoors:** hills, trees and a flag;
  - **distance:** a graticule and an arc;
  - **classic:** as now.

  Check contrast on screen and in print, and A4 landscape fit. Pass T037. The e2e run covers the
  classic theme end to end; each theme's screen, 320 px and A4 print were checked in a browser.

**Checkpoint**: every story, including the themes, is complete.

## Phase 8: Polish & Cross-Cutting

- [x] T031 [P] `tests/e2e/fun-awards.spec.ts` (Playwright, phone and desktop projects). Seed a final
  contest with fun awards through the e2e server's fixtures. Check:
  - the Results section, a fun certificate and the print-all page;
  - axe;
  - no horizontal scroll at 320 px.

  Add the new pages to the 019 accessibility views (`tests/acceptance/views.ts`).
- [x] T032 [P] Docs:
  - `docs/results.md`: what fun awards are, the 17 measures, ties, and when they're fixed.
  - `docs/OPERATIONS.md`: a section "Giving fun awards", in the order switch on, preview,
    finalise, print all.
  - `docs/FREE_TIER_BUDGET.md`: fun awards' rows per revision, and that a preview writes nothing.
- [x] T033 [P] `docs/TRACEABILITY.md`: map 026's FR-001–FR-019 and SC-001–SC-006 to their tests.
  Add spec 026 to the README's "Built so far" sentence.
- [X] T034 Real-data check `scripts/admin/fun.real-data.node.test.ts`, skipped unless
  `data/private/scrabble-2026/fun-reference.json` exists.
  - **Reference file:** first write `fun-reference.json` from the club's CSV export, as
    `{kind, winners[], measure}`. It is private and never committed.
  - **The test:** re-runs the contest into a local database, moves it to judging, previews, and
    compares with the reference. It expects 17 kinds given and at least 15 matching winners.
  - **Differences:** record each one in
    `specs/026-fun-awards/research.md` § "Differences from the reference" (SC-002), with counts and
    reasons only, no callsigns beyond the public winners.
- [ ] T035 Full checks: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm run build`, `npm run test:e2e`, `npm run check:migrations`, `npm run check:portability`.

## Dependencies & Execution Order

- **Setup (T001)** → **Foundational (T002–T006)** → the user stories.
- **US1 (T007–T014)** needs T004–T006. It is the MVP: the preview, with nothing written.
- **US2 (T015–T020)** needs US1's `funAwards` and `funPreview`, and T002–T003.
- **US3 (T021–T024)** needs US2's stored fun results.
- **US4 (T025–T028)** needs US2. It can run in parallel with US3.
- **US5 (T029–T030)** needs US2's settings.
- **US6 (T036–T039)** needs US3's certificate responses and page.
- **Phase 8** needs everything, and T034 needs US1 at least.

### Parallel opportunities

- T003 runs alongside T002 and T004–T006.
- **In US1:** tests T007–T010 can be written together. Then T011, T012, T013 and T014 run in that
  order, and T014 can start once T013's types exist.
- **In US2:** tests T015–T017 can be written together.
- **After US2:** US3, US4 and US5 can run in parallel; they touch different files, except that
  `finalise.ts` is shared by T019 and T023, which run in that order.
- T031, T032 and T033 can run in parallel.

### Parallel example: User Story 1

```text
Write together: T007 measure.test.ts, T008 fun-awards.test.ts, T009 preview.test.ts, T010 fun.node.test.ts
Then: T011 measure.ts → T012 index.ts → T013 results/fun.ts → T014 command
```

## Implementation Strategy

1. **MVP (US1):**
   - complete T001–T014;
   - stop and preview Scrabble 2026 locally against the private data (T034's comparison);
   - confirm at least 15 of 17 winners before any storage code exists.
2. **Stored with results (US2), then the certificates (US3):** what the owner asked for.
3. **Results tab (US4), then settings visibility (US5).**
4. **Phase 8:** the e2e journey, docs, traceability, the real-data check and all checks.
5. **The live run is not a task.** It follows the 025 live re-run and 026 quickstart §4, only with
   the owner's explicit go-ahead for each write: switch on, then finalise.
