# Tasks: Home notice card

**Input**: Design documents from `specs/037-home-notice-card/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md,
contracts/commands.md, contracts/ui.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and must fail
before the code exists. Fixtures use example.org addresses and made-up titles, never War Machines
or its address (constitution II: club values are installation data).

**Order**:

- Phase 2 (`parseNotice`, `noticeShowing`, `Settings.notice`) blocks both stories.
- US1 (the card, P1) and US2 (the commands, P1) both need only Phase 2 and can be built side by
  side. US1's tests seed the setting directly. US2's tests read `/config` through US1's T009, so
  US2's `/config` assertions pass only once T009 is done.
- Release last, with the owner's go-ahead at each step.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1, US2)

## Phase 1: Setup

- [X] T001 Create branch `037-home-notice-card` from `main` and commit
  `specs/037-home-notice-card/` (spec, checklist, plan, research, data-model, contracts,
  quickstart, tasks). Run `ls docs/decisions` to confirm the next free ADR is `0040`. If another
  spec took it, renumber every reference in this folder.

## Phase 2: Foundational (blocks both stories)

- [X] T002 [P] Write failing tests in `apps/worker/test/branding/notice.test.ts`, beside
  `branding.test.ts` and using its `put` helper pattern. Test `parseNotice`:
  - accepts `{ title, text, url }` and fills `linkText` with `"Go to " + title` and `until` with
    `null`;
  - trims every field;
  - limits after trimming: title "1–80 characters", text "1–200 characters", linkText "1–40
    characters when given" (each exactly at the limit passes, one over fails, empty fails);
  - `url` must pass radio-kit `isValidClubUrl`: refuses `ftp://example.org`, `https://user:pw@example.org`,
    a 201-character address and `https://localhost`;
  - `until` must be `YYYY-MM-DD` and a real date: `2027-12-31` and `2028-02-29` pass; `2027-02-30`,
    `2027-13-01`, `27-12-31` and `2027-12-31T00:00` fail;
  - non-objects, arrays, `null` and objects with non-string fields give `null`.

  Test `noticeShowing(notice, now)`: true with `until: null`; with `until: '2027-12-31'`, true at
  `2027-12-31T23:59:59Z` and false at `2028-01-01T00:00:00Z`.

  Test `loadSettings`: `notice` is `null` with no row; is the parsed notice with a good
  `home.notice` row; is `null` with an unusable row and logs `{"event":"settings.notice_invalid"}`.
- [X] T003 Make T002 pass in `apps/worker/src/settings.ts`:
  - export `HomeNotice` (`title`, `text`, `url`, `linkText`, `until: string | null`), the limits
    (`NOTICE_TITLE_MAX = 80`, `NOTICE_TEXT_MAX = 200`, `NOTICE_LINK_MAX = 40`) and
    `NOTICE_KEY = 'home.notice'`;
  - export `parseNotice(value: unknown): HomeNotice | null`;
  - export `noticeProblem(input: Record<string, string | undefined>): string | null`, giving one
    message that names the first field at fault, in the wording of contracts/commands.md (reuse
    the `club-url` address wording for `url`);
  - export `noticeShowing(n: HomeNotice, now: number): boolean`, where `now` is unix seconds, as
    elsewhere in the Worker;
  - add `notice: HomeNotice | null` to `Settings`, `null` to `DEFAULT_SETTINGS`, and read
    `NOTICE_KEY` in `loadSettings`, logging `settings.notice_invalid` when it fails, as
    `wrapped.music` does.

  Run `npm test -- apps/worker/test/branding` and `npm run typecheck`.

**Checkpoint**: the notice can be stored, read and checked; nothing shows it yet.

## Phase 3: User Story 1 - A visitor finds the club's contest on another site (Priority: P1) 🎯 MVP

**Goal**: a stored notice shows as the first card on the home page and links out.

**Independent Test**: seed `home.notice`, open the home page signed out and signed in; the card is
first, its link opens the address, and it has no Enter button, top five or count.

### Tests for User Story 1 (write first, must fail)

- [X] T004 [P] [US1] In `apps/worker/test/branding/notice.test.ts`, add `/config` tests through
  `client().get('/config')`:
  - no row gives `notice: null`;
  - a good row gives `{ title, text, url, linkText }` with no `until` key;
  - a row with no `linkText` gives `linkText: "Go to <title>"`;
  - a row whose `until` day has passed (against the test clock `T0`) gives `notice: null`;
  - an unusable row gives `notice: null`;
  - the response keeps `Cache-Control: no-store`.
- [X] T005 [P] [US1] Write `apps/web/src/pages/home-notice.test.tsx`, following
  `home-contest.test.tsx`'s set-up for config and `/home`. Test:
  - with `config.notice` set and contests listed, the first `li.card` in the Contests list is the
    notice: an `h3` with the title (not a link), a `p.tag` "On another site", the text, and one
    link with the link wording, `href` = url, `rel="noopener noreferrer"`, no `target`, and an
    accessible description of "On another site";
  - the notice card has no Enter button, no `ol.top5`, no leaderboard link and no entrant count;
  - the contest cards follow, unchanged;
  - with a notice and no contests, the line reads "There are no Worked All contests to enter at the
    moment.";
  - with `notice: null` or missing, there is no notice card and the line reads "There are no
    contests to enter at the moment.";
  - before config loads (`config` null), there is no notice card.

### Implementation for User Story 1

- [X] T006 [P] [US1] Add `notice?: { title: string; text: string; url: string; linkText: string } | null`
  to `SiteConfig` in `apps/web/src/lib/site.ts`, with a `/** 037 */` comment.
- [X] T007 [US1] In `apps/web/src/pages/Home.tsx`, add a `NoticeCard` component and render it as the
  first item of `ul.cards` when `config?.notice` is set, as in contracts/ui.md: `li.card.card--notice`,
  `h3` title, `p.tag#home-notice-where` "On another site", `p` text, and an `a.btn` with
  `rel="noopener noreferrer"` and `aria-describedby="home-notice-where"`. Change the empty-list
  line to "There are no Worked All contests to enter at the moment." only while the notice shows.
  Update the file's header comment to mention 037. Make T005 pass.
- [X] T008 (Both pass unchanged. The empty-list line moved from before `ul.cards` to after it, recorded in contracts/ui.md.) [US1] Check `apps/web/src/pages/home.test.tsx` and `home-contest.test.tsx` pass
  unchanged (SC-003). If one fails, fix the code, not the test.
- [X] T009 [US1] In `apps/worker/src/http/routes/config.ts`, send `notice`: `null` unless
  `s.notice` is set and `noticeShowing(s.notice, now)`, where `now` comes from the request
  context's clock as other routes use it (so tests can fix it). Otherwise send
  `{ title, text, url, linkText }` without `until`. Update the header comment to mention 037. Make
  T004 pass.
- [X] T010 (Passes on desktop and phone. React keeps the address as given, so the test expects `https://example.org`.) [US1] Add a Playwright test to `tests/e2e/public.spec.ts`:
  - set a notice with the `cli` helper (`settings notice set --title "Example Contest 2027"
    --text "The club's next contest runs on its own site." --url https://example.org
    --reason e2e`);
  - open Home; the first card is the notice, with no Enter button, and its link's `href` is
    `https://example.org/` (don't follow it);
  - run axe on the Contests list at 320 px in light and dark themes, as the existing a11y tests do,
    with no new violations;
  - clear the notice in a `finally` so later tests see the home page without it.

  This test needs US2's command (T013), so run it after T013.

**Checkpoint**: with a notice in the database, the home page shows the card (SC-001, FR-005 to
FR-010).

## Phase 4: User Story 2 - An organiser puts up and takes down a notice (Priority: P1)

**Goal**: organisers set, show and clear the notice with audited commands.

**Independent Test**: set a notice with the command, see it in `/config`, clear it, see it gone;
the audit log holds both changes with their reasons.

### Tests for User Story 2 (write first, must fail)

- [X] T011 [P] [US2] Write `scripts/entrants/settings-notice.test.ts`, following
  `settings-branding.test.ts` (`run`, `audits`, `client`, `T0`). Test:
  - `settings notice set --title … --text … --url https://example.org --link-text … --until
    2027-12-31 --reason r` gives exit 0, a reply showing the block in contracts/commands.md,
    `/config` returning the notice, and an audit row
    `{ action: 'settings.notice', actor: 'organiser:org', target: 'home.notice', reason: 'r' }`
    whose `detail_json` is the stored object;
  - setting again replaces the whole notice: a second set without `--link-text` leaves no old
    link wording;
  - `show` gives "Showing:" with the block; after a set with a past `--until`, it gives "Lapsed on
    <date>; the home page doesn't show it." and the set reply includes "That day has passed, so the
    home page won't show it.";
  - `show` with nothing stored gives "No notice set."; with an unusable row put by hand it gives "A
    notice is stored but isn't usable; the home page doesn't show it.";
  - `clear --reason r2` gives exit 0, "The notice is cleared; the home page no longer shows it.",
    `/config` `notice: null`, and an audit row `settings.notice-clear`;
  - refusals give exit 1 and store nothing (no settings row, no audit row): an 81-character title,
    a 201-character text, a 41-character link wording, `--url ftp://example.org`,
    `--until 2027-02-30`; each message names the field;
  - usage errors give exit 2: no `--title`, no `--text`, no `--url`, no `--reason` on set or clear,
    and an unknown subcommand;
  - `--json` output carries `{ notice, showing }`.

### Implementation for User Story 2

- [X] T012 (When the last day has already passed, the reply opens "The notice is stored:", recorded in contracts/commands.md.) [US2] In `scripts/entrants/commands.ts`, add a `noticeCommand(c, sub, a)` reached from
  `settings` with `cmd === 'notice'`, as `logo` is:
  - `set`: read `--title`, `--text`, `--url`, `--link-text` and `--until` with `flag()`; a missing
    title, text or url is a `UsageError`; `reasonOf(a)` for the reason; `noticeProblem` refusal;
    otherwise one `db.batch` of `setRawSettingStmt(c.db, NOTICE_KEY, stored, c.now)` and
    `audit(c, 'settings.notice', NOTICE_KEY, reason, stored)`, where `stored` holds only the
    trimmed fields given; reply as contracts/commands.md, with the past-day warning from
    `noticeShowing`;
  - `show`: read the row directly (`SELECT value_json FROM settings WHERE key = ?1`) so it can
    tell "none", "unusable", "lapsed" and "showing" apart;
  - `clear`: one batch of a delete of `NOTICE_KEY` and `audit(c, 'settings.notice-clear', NOTICE_KEY, reason)`.
    Widen `clearSettingStmt` in `apps/worker/src/settings.ts` to take `NOTICE_KEY`, as it takes
    `LOGO_KEY`;
  - add `notice set|show|clear` to `SETTINGS_USAGE`.
- [X] T013 [US2] Make T011 pass. Run `npm test -- scripts/entrants` and `npm run typecheck`.

**Checkpoint**: both stories work on their own and together (quickstart steps 1–4).

## Phase 5: Polish & Cross-Cutting

- [X] T014 [P] Write `docs/decisions/0040-home-notice-not-a-contest.md` in the house ADR form:
  context (War Machines 2027 runs elsewhere; the owner's question on 2026-12-17), decision (a
  setting shown on Home, served in `/config`, not a contest row; research R1–R3), consequences
  (one notice at a time; Home only; no migration), alternatives (placeholder contest, `notices`
  table, `/home` field).
- [X] T015 (The example uses contest.example.org, not the War Machines address, to keep club values out of the shared docs: Principle II.) [P] In `docs/OPERATIONS.md`, add the three `settings notice` commands beside the other
  settings examples (near the `settings logo` and `settings club-url` lines), with the War Machines
  example from quickstart.md step 1 marked as an example and `--env remote`.
- [X] T016 [P] Add a `## 037 home notice card` section to `docs/TRACEABILITY.md`, after the 036
  section, mapping FR-001 to FR-010 and SC-001 to SC-005 to the tests from T002, T004, T005, T010
  and T011, in the same table form as 035.
- [X] T017 (2026-12-17: typecheck, lint and build pass; main chunk 109.8 KB. `npm test` 421 files, 3,164 tests pass. One first run had 9 timeouts in unrelated slow tests under load; two reruns were clean. `http-skeleton.test.ts` gained `notice: null`. `npm run test:e2e`: 129 passed, 3 skipped.) Run the full local checks: `npm run typecheck`, `npm run lint`, `npm test`,
  `npm run build` (bundle budget and engine guard) and `npm run test:e2e`. Fix anything that fails.
- [X] T018 (Steps 1, 3 and 4 run with the real `npm run entrants` against the local database, all as contracted; the missing-value usage message was shortened to name the `set` form. Step 2 is covered by T010 against the e2e server, light and dark at 320 px; nothing overflowed, so no CSS was added.) Walk through `specs/037-home-notice-card/quickstart.md` steps 1–4 against `npm run dev`
  and look at the card at 320 px in both themes. If long text overflows, add
  `overflow-wrap: anywhere` to `.card--notice` in `apps/web/src/styles.css` (no new colours) and
  re-run T017. Note the outcome here.
- [X] T019 (Sizes recorded: 109.7 → 109.8 KB.) Update `plan.md` and the contracts if anything was built differently, and record the
  main chunk size before and after from T017's build in plan.md's Performance Goals.

## Phase 6: Release (owner approval at each step)

- [X] T020 (PR #52, opened 2026-12-18 on the owner's go-ahead. Its first CI run failed only the rollback-note check, because the PR changes `scripts/`; a Rollback section was added to the description.) **Ask the owner** before pushing `037-home-notice-card`. Open the PR (body ends with the
  Claude Code line) and watch CI.
- [ ] T021 **Ask the owner** to merge. Merging to `main` deploys; confirm the deploy passed and
  `/api/v1/config` on the live site returns `"notice": null`.
- [ ] T022 **Ask the owner** before setting the live notice, and confirm the wording and last day
  with them. Then run quickstart step 1 with `--env remote` and check the live home page.

## Dependencies & Execution Order

- **Setup** (T001) is done.
- **Foundational** (T002 → T003) blocks both stories.
- **US1**: T004, T005 and T006 can start together after T003. T007 needs T005 and T006. T008 follows
  T007. T009 needs T004. T010 needs T007, T009 and T013.
- **US2**: T011 can start after T003. T012 → T013. T013's `/config` checks need T009.
- **Polish** after both stories. T017 before T018 and T019.
- **Release** last, in order: T020 → T021 → T022.

## Parallel Opportunities

- After T003: T004 (Worker `/config` tests), T005 (web tests), T006 (web type) and T011 (CLI tests)
  touch different files.
- T014, T015 and T016 (three different docs) can be written together.

## Implementation Strategy

1. Phase 2, then US1 (T004–T009): with a notice put in the database by hand, the card works. This
   is the MVP.
2. US2 (T011–T013) makes it settable without SQL, then T010 proves both end to end in a browser.
3. Polish, then release with the owner's go-ahead at each step. Setting the War Machines notice
   live is the last step (T022), not part of the merge.
