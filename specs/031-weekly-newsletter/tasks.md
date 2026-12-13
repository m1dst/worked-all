# Tasks: Weekly club newsletter

**Input**: Design documents from `specs/031-weekly-newsletter/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/http.md,
contracts/email.md, contracts/ui.md, contracts/cli.md, quickstart.md

**Tests**: test-first (constitution VIII). Each change's tests are written first and must fail
before the code exists. Tests use synthetic callsigns (G4TST, M0TST, AT3TST), the test clock, and a
recording double for the `EMAIL` binding. Run vitest from PowerShell on Windows.

**Order**:

- Phase 2 (migration, mailer, settings, email blocks) blocks every story.
- US1 (the list address, P1) needs Phase 2.
- US2 (the round-up, P1) needs Phase 2; its sending step needs US1's address.
- US3 (preview and hold, P1) needs US2's stored issue.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story from spec.md (US1–US3)

## Phase 1: Setup

- [X] T001 Rebase `031-weekly-newsletter` onto `main` once 034 has merged. Confirm with
  `ls migrations docs/decisions` that the next free migration is `0021` and the next ADR is `0034`,
  and renumber every reference in `specs/031-weekly-newsletter/` if not.
- [X] T002 [P] Write the ADR `docs/decisions/0034-weekly-newsletter.md`. It covers:
  - one configured address, no member addresses (FR-002);
  - the stored issue row and its states, and the guarded send (research R3);
  - the job's timetable, gathering on Sunday and again on Monday (R4);
  - `activity.key` and point lookups for Catch of the week (R7);
  - the email blocks in radio-kit (R8);
  - the site's address taken from the organiser's request (R9);
  - the preview as its own document with its own CSP (R10).

## Phase 2: Foundational (blocks all stories)

- [X] T003 Write a failing migration test in `apps/worker/test/migration-0021.test.ts`. It checks:
  - `newsletter_issues` exists with `week TEXT PRIMARY KEY CHECK (length(week) = 8)`, `state` limited
    to `'preparing', 'prepared', 'held', 'sent', 'failed', 'skipped'`, `note` ≤ 1000, `subject` ≤ 200,
    `html` ≤ 102400, `text` ≤ 51200, `reason` ≤ 300, `failure` ≤ 200, `cursor` ≤ 64, and
    `facts_json` valid JSON ≤ 65536;
  - `activity.key` exists, is nullable and is limited to 200 characters;
  - `job_state` accepts `'newsletter'` and has its row; every existing job row and its state survive;
  - `organiser_notices` accepts the kind `'newsletter.failed'`; existing notices survive.
- [X] T004 Write `migrations/0021_newsletter.sql` exactly as in data-model.md: the
  `newsletter_issues` table (`WITHOUT ROWID`), `ALTER TABLE activity ADD COLUMN key TEXT CHECK (key IS
  NULL OR length(key) <= 200)`, and the `job_state` and `organiser_notices` rebuilds widening their
  CHECK lists (copy the pattern of `migrations/0010_organisers.sql`). Add a header comment: forward
  only; rollback is to deploy the earlier Worker and leave the new table and columns, or restore the
  backup. Add `'newsletter'` to `JobName` in `packages/refdata/src/types.ts`. T003 must pass.
- [X] T005 [P] Add the audit actions `newsletter.address`, `newsletter.settings`, `newsletter.note`,
  `newsletter.test`, `newsletter.hold`, `newsletter.release`, `newsletter.send`, `newsletter.sent`,
  `newsletter.failed` and `newsletter.skipped` to `AUDIT_ACTIONS` in
  `apps/worker/src/refdata/audit.ts`, with a test in `apps/worker/test/audit.test.ts`.
- [X] T006 [P] Widen the mailer: in `apps/worker/src/env.ts`, `OrganiserMailer.send` takes an optional
  `html` and a `from` that may be `{ email, name }`. In `apps/worker/src/organisers/email.ts`, add
  `sendEmail(env, { to, subject, text, html?, fromName? })` returning `{ status: 'ok' | 'unverified' |
  'failed'; code? }` (it never throws, and reuses `VERIFY_CODES`), and make `sendOrganiserEmail` use
  it. Test first in `apps/worker/test/organisers/organisers.test.ts`: HTML and text both reach the
  binding; an `E_RECIPIENT_*` error reads `unverified`; other errors `failed`.
- [X] T007 [P] In radio-kit (`../radio-kit/src/email/`), write the email blocks with tests first
  (`../radio-kit/test/email.test.ts`):
  - `escapeHtml`;
  - `shell({ title, preheader, body, dark })` (the 600 px centred `role="presentation"` table, the
    `color-scheme` meta, a `<style>` block for the phone media query only);
  - `headerBand`, `statTiles`, `card({ edge, emoji, heading, body })`, `progressBar(percent)`,
    `button({ href, label })` (with VML for Outlook);
  - `assertEmailSafe(html)`: throws on `<svg`, `<script`, `<link`, `@import` or an `<img>` without
    `width`, `height` and `alt`.

  Add `./email` to radio-kit's exports. Run radio-kit's tests locally (it has no CI).
- [X] T008 Ask the owner to tag radio-kit `v0.8.0`, then pin it in `package.json` and run
  `npm install`. Until then, use a local `file:` link only in the working tree, never committed.
- [X] T009 [P] Write `apps/worker/src/newsletter/week.ts` with tests first
  (`apps/worker/test/newsletter/week.test.ts`): `issueWeek(now)` (the ISO week, as `isoWeek` in
  `public/snapshot.ts`), `weekBounds(week)` (Monday 00:00 to the next Monday 00:00 UTC),
  `prepareAt(week)` (Sunday 20:00 UTC), `sendAt(week)` (the following Monday 07:00 UTC) and
  `baselineWeek(week)` (the snapshot week at the start of the issue's week, research R6).

**Checkpoint**: the database, the mailer and the email blocks are ready. Nothing is sent yet.

## Phase 3: User Story 1 — The organiser sets the list address (Priority: P1) 🎯 MVP

**Goal**: an organiser sets, tests and removes the list address, chooses what a quiet week does, and
sees whether email is set up.

**Independent Test**: on a test installation with the binding double, set the address with a reason,
Send test (delivered, or "needs verifying" for an unverified address), remove it; the audit rows
never contain the address.

- [X] T010 [P] [US1] Write failing tests in `apps/worker/test/newsletter/settings.test.ts` for
  `apps/worker/src/newsletter/settings.ts`: parsing and storing `newsletter.to` (normalised with
  `normaliseEmail`; rejected otherwise), `newsletter.quiet` (`"skip"` default or `"short"`),
  `newsletter.origin` (`https://` origin, no path) and `newsletter.note` (`{ week, text }`, text
  1–1,000 characters); every write batched with its audit row; no audit row or log line contains the
  address (FR-001).
- [X] T011 [US1] Write `apps/worker/src/newsletter/settings.ts` (keys, `loadNewsletterSettings`,
  `setAddressStmts`, `removeAddressStmts`, `setQuietStmts`, `setNoteStmts`), following
  `apps/worker/src/activity/settings.ts`. T010 must pass.
- [X] T012 [P] [US1] Write failing route tests in `apps/worker/test/newsletter/routes.test.ts` for
  contracts/http.md: `GET /organiser/newsletter` (email available or not, address masked, quiet,
  note, issue summary, `nextSend`); `POST /address` (stores the address and the request's origin);
  `/address/remove`; `/test` (`ok`, `unverified` with an `E_RECIPIENT_*` double, `failed`; at most 5 a
  day); `/settings`; 404 for non-organisers; 400 `VALIDATION_FAILED`; `EMAIL_UNAVAILABLE` without a
  binding.
- [X] T013 [US1] Write `apps/worker/src/http/routes/organiser-newsletter.ts` with those routes, using
  `requireOrganiser`, `organiserWrite` and `reasonOf` from `apps/worker/src/organisers/guard.ts`, and
  register it beside `registerOrganiserEmailRoutes` in `apps/worker/src/http/routes/organiser.ts`. The
  test message renders with the radio-kit blocks (contracts/email.md "Test message"). T012 must pass.
- [X] T014 [P] [US1] Write failing web tests in `apps/web/src/organiser/newsletter.test.tsx` for the
  Organiser page section (contracts/ui.md: not set up, no address, address set with the next send)
  and the newsletter page's first two parts (the address with Save, Remove and Send test and its
  status line; quiet weeks).
- [X] T015 [US1] Write `apps/web/src/organiser/NewsletterSection.tsx` (shown after "Your email" in
  `apps/web/src/pages/Organiser.tsx`) and `apps/web/src/organiser/Newsletter.tsx` at
  `/organiser/newsletter`, lazy-loaded in `apps/web/src/App.tsx`. Labels on every control, status
  lines in `role="status"`, no inline styles. T014 must pass. Run `npm run build`: the main chunk
  stays ≤ 150 KB.
- [X] T016 [US1] Write the setup guide in `docs/OPERATIONS.md` ("Weekly newsletter"): what the
  newsletter is, setting the address, and verifying a mailing-list address with Cloudflare without
  emailing every member, with the Groups.io steps of research R12 (non-member posting on for a moment,
  open the pending message, click the link, Delete; subscribe the From address, not moderated, No
  Email; leave "Plain Text Only" and "Normalize HTML Emails" off; Groups.io's footer and "via
  Groups.io"). The page's "needs verifying" link points here.

**Checkpoint**: the address can be set and tested. No issue is prepared yet.

## Phase 4: User Story 2 — A fun weekly round-up (Priority: P1)

**Goal**: every Monday at 07:00 UTC, the list gets the week's round-up, each section only when it
has something to say, every figure matching the site.

**Independent Test**: on a test installation with a week of synthetic uploads (test clock), run the
job through Sunday 20:00 and Monday 07:00: one email reaches the binding double, and each section's
figures match the site's own views for that week.

- [X] T017 [P] [US2] Write failing gather tests in `apps/worker/test/newsletter/gather.test.ts`, one
  per section of research R5, each comparing with the site's own view where one exists (SC-002):
  - the week in numbers equals `activity_weeks` `'*'` for this week and last;
  - On the move against `rank_snapshots` of `baselineWeek`, with a new leader named, a member whose
    score fell (a disallowance) not shown as a climber, and the section left out without the
    snapshot;
  - New on the board from this week's `activity` lines, at most 5 and "more";
  - Catch of the week: the fewest holders among at most 10 keyed lines, ties to the earliest, lines
    without `key` skipped;
  - Welcome from `entries.first_upload_at`; Set complete from `scores.completed_at`; Nearly there
    from 030's `nearlyThere`;
  - Coming up: uploads closing, schemes opening or ending, period ends and secret reveals in the next
    14 days;
  - Results: a `final` revision published in the week, with its awards and fun awards;
  - Year on the Air: `wrapped_years.published_at` in the week;
  - nothing reads `contacts` (FR-004), and only public fields appear (FR-007).
- [X] T018 [US2] Write `apps/worker/src/public/activity.ts`'s `key` (the credit's key, written with
  each activity line), with a test in `apps/worker/test/public/activity.test.ts` that the public
  activity view doesn't return it.
- [X] T019 [US2] Write `apps/worker/src/newsletter/gather.ts`: one function per section returning its
  part of `IssueFacts` (data-model.md), and `SECTIONS`, the order the job gathers them in. T017 must
  pass.
- [X] T020 [P] [US2] Write failing render tests in `apps/worker/test/newsletter/render.test.ts` for
  contracts/email.md: the subject; the section order; sections left out when empty; "and N more"
  links; the note first; Year on the Air leading its week; the quiet `short` issue; the text version
  holding every figure the HTML holds (FR-005b); `assertEmailSafe` passing; every link and picture
  absolute to `newsletter.origin`; every database value escaped (a callsign like `<b>` shows as text);
  under 100 KB for 300 members' worth of facts; the logo left out (club name instead) when it is
  WebP.
- [X] T021 [US2] Write `apps/worker/src/newsletter/render.ts`: `renderIssue(facts, note, club,
  origin)` → `{ subject, html, text }`, pure, built from the radio-kit email blocks. T020 must pass.
- [X] T022 [P] [US2] Write failing job tests in `apps/worker/test/newsletter/job.test.ts`:
  - not due without the binding or the address;
  - at Sunday 20:00 the issue goes `preparing` → `prepared`, a section or two per run, each run's
    statements within budget;
  - at Monday 07:00 the facts are gathered again and the issue is sent once, `sent`, with an audit
    row `newsletter.sent` and the note cleared;
  - a quiet week with `skip` is `skipped` and nothing is sent; with `short` the short issue is sent;
  - a failed send is retried once at the next run, then `failed`, with an organiser notice
    `newsletter.failed`, an audit row and a `siteAttention` item for the digest (FR-011);
  - reads for a 300-member fixture stay under 10,000 rows (SC-003);
  - no table holds an entrant email address after a full week (SC-004).
- [X] T023 [US2] Write `apps/worker/src/newsletter/job.ts` and `apps/worker/src/newsletter/send.ts`
  (the guarded `UPDATE … WHERE week = ? AND state IN ('prepared', 'held')` that only one sender wins,
  then the send, then the outcome). Add the `newsletter` entry to `SCHEDULE` in
  `apps/worker/src/refdata/jobs.ts` after `snapshot` and its handler in
  `apps/worker/src/refdata/registry.ts`; the failure item in
  `apps/worker/src/organisers/attention.ts`; and issues older than 12 weeks to
  `apps/worker/src/refdata/prune.ts`. T022 must pass.
- [X] T024 [US2] Add `newsletter show` and `newsletter preview [--week] [--out]` (contracts/cli.md) in
  `scripts/admin/newsletter.ts`, registered in `scripts/admin/help.ts` and the dispatch (reads only),
  with tests in `scripts/admin/newsletter.test.ts`. Preview writes the HTML and a `.txt` beside it and
  stores nothing.

**Checkpoint**: issues are prepared and sent weekly. Organisers can't preview or hold them yet.

## Phase 5: User Story 3 — Preview and hold (Priority: P1)

**Goal**: organisers see the issue as it will arrive, write a note, hold it, release it, send it now,
or send themselves a copy.

**Independent Test**: prepare an issue (test clock), open the preview, add a note (the preview shows
it at once), hold it: at Monday 07:00 nothing is sent; release and Send now: it is sent once, even
with two presses at once.

- [X] T025 [P] [US3] Write failing route tests in `apps/worker/test/newsletter/routes.test.ts`
  (extend it): `GET /preview` HTML with its own CSP header (`default-src 'none'; style-src
  'unsafe-inline'; img-src 'self'; frame-ancestors 'self'`) and `nosniff`, and the text version; 404
  for a week with no issue; `/note` re-renders a `prepared` or `held` issue at once (FR-005d);
  `/hold` and `/release` with `WRONG_STATE`; `/send` with two concurrent calls giving one `sent` and
  one `ALREADY_SENT` (FR-010); `/copy` sending to the organiser's own address, 409 `NO_EMAIL` without
  one.
- [X] T026 [US3] Add those routes to `apps/worker/src/http/routes/organiser-newsletter.ts`. T025 must
  pass.
- [X] T027 [P] [US3] Write failing web tests in `apps/web/src/organiser/newsletter.test.tsx` (extend
  it) for the newsletter page's note (a live count to 1,000) and "This week's issue" (state and
  gathered time, Hold or Release with a reason, Send me a copy, Send now with a confirmation dialog,
  the preview `<iframe sandbox>` titled "Preview of this week's newsletter", and the plain text in a
  disclosure).
- [X] T028 [US3] Add them to `apps/web/src/organiser/Newsletter.tsx`. T027 must pass.
- [X] T029 [US3] Write the e2e `tests/e2e/newsletter.spec.ts` (test clock and the binding double):
  set the address and Send test; prepare an issue; the preview frame shows the week's figures; a note
  appears in it; Hold, then at the Monday time nothing is sent; Release and Send now sends once. Axe
  on the newsletter page at 320 px and on desktop.

## Phase 6: Polish & cross-cutting

- [X] T030 [P] Update `docs/TRACEABILITY.md` (FR-001–FR-012, FR-005a–e and SC-001–SC-004 → tests) and
  `docs/FREE_TIER_BUDGET.md` (rows read per issue for 20 and 300 members, measured by T022; writes per
  week; email sends free to verified addresses).
- [ ] T031 [P] Check the rendered HTML in the mail clients of quickstart.md § 3 (light and dark,
  phone and computer) using Send me a copy on a local or rehearsal install, and record the results in
  `specs/031-weekly-newsletter/quickstart.md` (FR-005c). Fix what doesn't hold up in the radio-kit
  blocks or `render.ts`.
- [ ] T032 Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (every project),
  `npm run build` (bundle ≤ 150 KB) and the whole e2e suite with `WA_E2E_PORT=8790 npx playwright
  test`. All must be green before asking to push.
- [ ] T033 Ask the owner before pushing and opening the PR. Its body needs a `## Rollback` section
  (it touches `migrations/` and `scripts/`). After the merge (its own OK), each live step needs its
  own OK: verifying the list address with Cloudflare and the Groups.io settings (quickstart § 4),
  then setting the address and Send test.

## Dependencies

- Phase 1 → Phase 2 → stories. T008 (the radio-kit tag) blocks T013, T021 and later tasks that render
  email; T007's blocks can be used through a local link meanwhile.
- US1 → US2's sending (the job needs the address); US2's gathering and rendering (T017–T021) can be
  built alongside US1.
- US3 needs US2's stored issue (T023).
- Polish comes last; T031 needs a working render (T021) and Send me a copy (T026).

## Parallel examples

- After T004: T005, T006, T007 and T009 together.
- In US1: T010, T012 and T014 together (all tests first).
- In US2: T017, T020 and T022 together; then T019 and T021.
- In Polish: T030 and T031 together.

## Implementation strategy

1. **MVP = Phase 2 + US1 + US2.** A weekly round-up goes to the list automatically. Without US3
   nothing can be previewed or held, so don't switch it on live before US3.
2. Add US3 (preview, note, hold, send now, copy). The feature is then complete.
3. Before switching on live: the mail-client checks (T031) and the Groups.io steps against a test
   group (quickstart § 4).

## Implementation notes

- **Catch of the week** checks the first **5** different keys of the week's lines, not 10 (R7). D1
  counts about 3 rows per primary-key lookup, so 10 × 300 entrants alone read about 9,000 rows. With
  5, a 300-member issue reads 9,242 rows in all (SC-003, measured by `gather.test.ts`). The activity
  table has no board column, so each key is looked up on the scheme's main board.
- **Open schemes** follow the home page: `open`, or `closed` while uploads are still open. Coming up
  also lists `published` schemes' start dates, and counts 14 days from the gather time.
- **The week in numbers** uses the `'*'` row's `accepted` for contacts (hand-entered contacts aren't
  in it). **Welcome** is a member's first upload to any scheme.
- **The test status** of the list address is kept in a fifth setting, `newsletter.status`, cleared
  when the address changes.
- **The send's claim** is `sent_at`: set while unset, cleared on failure. The job doesn't start a
  week's issue more than a day after its send time, so an outage doesn't send a stale issue.
- **The club logo** is served with `Cross-Origin-Resource-Policy: cross-origin`, so webmail can show
  it; WebP logos are left out of the email (the club name shows instead).
- **The site's CSP** `frame-src` gains `'self'` for the preview frame.
- **The e2e** (T029) runs without an email binding (the e2e site has none). It covers the address,
  quiet weeks, the note in the preview frame, hold and release, and axe. Sending once under two
  presses, the retry and the failure path are covered by the Worker tests (`routes.test.ts`,
  `job.test.ts`).
