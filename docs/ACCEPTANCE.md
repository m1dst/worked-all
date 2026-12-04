# Acceptance register: WORKED_ALL_SPEC §13

WORKED_ALL_SPEC §13 sets nine product-level acceptance criteria. This register records, for each
one:
- **the claim**, in §13's words;
- **how it is proved:** an automated check, a measured run, or a manual check;
- **the evidence:** where it is, how to repeat it, and its last result;
- **its status.**

Feature 014 built it, for the launch of WAE 2027 on 1 January 2027.

**Re-check everything with one command**, which prints the status table and exits 1 on any gap:

```text
npm run acceptance                   # everything: about 4 minutes
npm run acceptance -- --no-browser   # the Vitest checks only
npm run acceptance -- --only AC5     # one criterion
```

The details go to `test-results/acceptance/status.md`, and each check's output to
`test-results/acceptance/logs/`.

**Statuses:**

| Status | Meaning |
|---|---|
| met | Every check passes, and any manual check is recorded as a pass. |
| met with a stated exception | Something can't be checked here, and the owner has accepted why and what stands in for it (`docs/acceptance/records.json`). |
| gap | A check fails, a manual check is missing or failed, or an exception is waiting for the owner. |

Manual checks and exceptions live in [acceptance/records.json](acceptance/records.json). The owner
alone fills in `acceptedBy` and `acceptedOn`. The machine side is
`scripts/acceptance/criteria.ts`, and `scripts/acceptance/register.node.test.ts` keeps the three in
step.

Last full run: 2026-12-03, on the development computer (Windows 11, Node 26).

## AC1 — The twelve historical schemes validate and score their fixture logs to golden results

- **Method:** automated.
- **Evidence:**
  - every preset validates with no warnings, scores its fixture to the hand-computed
    `expected.json`, and renders its approved rules text: `packages/rules-engine/test/golden/presets.test.ts`
    (002 T077), and in Node, workerd and jsdom: `packages/rules-engine/test/runtime/presets.runtime.test.ts`;
  - `scripts/acceptance/historical.node.test.ts` checks that the twelve schemes of
    WORKED_ALL_SPEC §5.9 are all presets, each with a fixture (logs, entrants, lists) and
    `expected.json`.
- **Last result:** 73 golden tests and 38 inventory tests passed.
- **Observation:** the twelve historical fixtures carry their expected results but no README with
  the hand working (002 didn't ask for one). 012's presets have one.
- **Status:** met

## AC2 — If 2025 data is available (D4), scoring it with the WAE 2025 preset gives a per-entrant comparison with the published table, with every difference attributed

- **Method:** automated, when the data exists.
- **Evidence:**
  - `scripts/acceptance/wae-2025.ts` compares WAE 2025, entrant by entrant, when
    `data/private/wae-2025/` holds the logs, the country file and `published.csv`. It writes the
    comparison there only, and fails on any unattributed difference
    (`scripts/acceptance/wae-2025.node.test.ts`).
  - On this computer: "not available here: no WAE 2025 data on this computer (D4; 002 T082)".
- **Exception:**
  - **Why:** no 2022–2025 contest data could be exported from the old system (002 T082), so the
    comparison can't run.
  - **Substitute evidence:** `packages/rules-engine/test/real-data/scrabble-2026.test.ts` (002 T087)
    replays 41,859 real 2026 club contacts. It requires exact per-entrant totals for WAE, Squares,
    Members and Prefix initials, with every adjustment documented, and found and fixed a real
    radio-kit bug. It runs where `data/private/scrabble-2026/` exists, as on the development
    computer. See also `docs/TRACEABILITY.md` (002 SC-008).
- **Owner acceptance:** pending. The owner sets `acceptedBy` and `acceptedOn` for AC2 in
  `docs/acceptance/records.json`.
- **Status:** gap, until the owner accepts the exception. Then: met with a stated exception.

## AC3 — A brand-new contest can be created, previewed against a real log, and opened with no code change

- **Method:** automated.
- **Evidence:**
  - `scripts/acceptance/new-contest.test.ts` takes a contest written by hand, "Worked All
    Continents 2027" (continent × band, an entity and valid set no preset uses), through
    `contest check`, `contest preview` against a log (which writes nothing), `contest draft`,
    `contest publish` and `results advance` to open, as data only.
  - The commands' own tests: `scripts/admin/contest-new.test.ts`,
    `scripts/admin/contest-check.test.ts`, `scripts/admin/preview.test.ts`.
- **Last result:** passed.
- **Status:** met

## AC4 — Incremental scoring equals a full rebuild for randomised upload orders and batch splits

- **Method:** automated (property tests).
- **Evidence:**
  - `apps/worker/test/scoring/property.test.ts` (005 T035, "master acceptance 4"): random contacts
    for three entrants go through the real Worker, in random batch splits (1 to the batch size)
    and random interleavings, and must equal `rebuildContest` byte for byte. It covers WAE 2027,
    Members, a Bingo contest and a per-period contest.
  - `apps/worker/test/results/rebuild-property.test.ts` (007 T020): after random judges'
    adjustments, the stored results still equal a full rebuild.
  - 013's season rehearsal also ends with `scoring rebuild` reporting "identical".
- **Last result:** passed.
- **Status:** met

## AC5 — An entrant can upload a 20,000-QSO ADIF on a mid-range phone and see a preview in under 10 s; the Worker stays within Free-plan CPU on every batch

- **Method:** automated and measured.
- **Evidence:**
  - `tests/acceptance/phone-upload.spec.ts` measures, at 360 × 780 px with touch, a 20,000-contact
    log from choosing the file to the preview, which must say "20,000 contacts in the file". It
    takes three runs at full speed and three with the processor slowed 4× (CDP).
  - The throttle may not reach the Web Worker that builds the preview, so the check also requires
    a conservative bound under 10 s: 4 × the full-speed median.
  - Server CPU per batch: `apps/worker/bench/scoring.bench-test.ts` (005 T049, ≤ 8 ms median per
    batch against the Free plan's 10 ms). Large uploads in the e2e suite: `tests/e2e/upload.spec.ts`.
- **Last result:** median 433 ms at 4×; bound 4 × 303 ms = 1.2 s. Limit 10 s.
- **Status:** met

## AC6 — The rules page for every preset is generated, readable, and matches scoring (golden text)

- **Method:** automated.
- **Evidence:**
  - every preset's rules text is generated from the compiled contest and compared with its approved
    `rules.expected.md`: `packages/rules-engine/test/golden/presets.test.ts`;
  - `scripts/acceptance/historical.node.test.ts` checks that all 24 presets have one.
- **Last result:** passed.
- **Status:** met

## AC7 — Awards respect `oneAwardPerEntrant`; certificates print on A4

- **Method:** automated.
- **Evidence:**
  - one award per entrant across boards: `packages/rules-engine/test/unit/award-decisions.test.ts`
    and `packages/rules-engine/test/unit/rank-awards.test.ts`;
  - the award certificate printed on one A4 landscape page, black on white:
    `tests/e2e/results.spec.ts` (007 T045);
  - both kinds, award ("Certificate of achievement", public) and participation (shown to its own
    entrant), each on exactly one A4 page: `tests/acceptance/certificates.spec.ts`.
- **Last result:** passed.
- **Status:** met

## AC8 — WCAG 2.2 AA across all views, mobile through desktop; contrast passes for both themes

- **Method:** automated and manual.
- **Evidence:**
  - `tests/acceptance/views.ts` lists every view: 28 entries, covering all 27 routes `App.tsx`
    serves plus a not-found page. `tests/acceptance/views.node.test.ts` fails when App.tsx gains a
    route that isn't listed.
  - `tests/acceptance/a11y-all.spec.ts` visits every view in light and dark, on desktop and at a
    360 px phone width, and requires:
    - no serious or critical axe violation of the WCAG 2.2 AA rules;
    - controls of at least 24 × 24 px;
    - every text contrast decided. Where axe can't decide (text partly covered in a sideways-
      scrolling table, one-letter headings), the contrast is measured instead: 4.5:1, or 3:1 for
      large text. Decorative symbols axe can't measure are exempt when they are `aria-hidden` and
      their meaning is also given as text.
  - Two self-checks show that the sweep catches a contrast failure.
  - `tests/acceptance/a11y-checklist.spec.ts` (019) checks, on every view, what the old manual
    checklist asked a person to check, wherever a machine can judge it
    ([the list of checks](../specs/019-a11y-checklist-automation/contracts/checks.md)):

    | Old manual step | Now checked automatically | Themes · widths |
    |---|---|---|
    | 1. Skip link | the first Tab focuses a visible "Skip to content"; Enter moves focus to the main content and its h1 | light · desktop, phone |
    | 2. Tab order, visible focus, no trap | every tab stop is reached in reading order, shows a focus change (an outline at least 3:1 where measurable), and the walk comes back round; no focused element is wholly hidden under fixed or sticky content (WCAG 2.2 2.4.11) | light, dark · desktop, phone |
    | 3. Headings and landmarks | exactly one h1, no skipped levels, one banner, main and footer, a navigation, nothing outside landmarks | desktop |
    | 4. Forms and the dialog | every field, button, select and link has a name; an error on each of the six forms (register, sign in, recover, upload, add a contact, enter a contest) is announced; the access-key dialog keeps focus and gives it back to the page | desktop, phone |
    | 5. Tables | every data table has a caption or name and header cells tied to its data | desktop |
    | 6. Live updates | upload progress and "Preview ready" change inside a polite live region that was already there, and focus doesn't move | desktop, phone |
    | 7. Certificates | the certificate has a name saying what it is; it prints on one A4 page (`tests/acceptance/certificates.spec.ts`) | desktop |
    | WCAG 1.4.10, 1.4.12, 1.4.4 | no sideways scrolling at 320 px except data tables in their own scroll area; no text clipped with WCAG's text spacing; at 200% zoom nothing clipped, no sideways scrolling, no control lost | as listed in the checks |

    Every check reports what it examined, and a self-check shows each one catching a planted
    failure.
  - The earlier evidence: `tests/e2e/a11y.spec.ts` and `tests/e2e/keyboard.spec.ts`.
- **Last result** (2026-12-04): 112 view checks passed (28 views × 2 themes × 2 widths). The 019
  checklist passed on all 28 views at both widths, with 0 failures: 1,764 tab stops walked (both
  themes), 880 controls named, 116 table cells and headers, 3,492 elements at 320 px, and 4,497
  text elements with WCAG text spacing and 2,172 at 200%; the six forms, the access-key dialog and
  the upload's live region passed at both widths, and every self-check caught its planted failure.
  The sweep found two problems, now fixed
  ([findings](../specs/019-a11y-checklist-automation/findings.md)).
- **Manual check:** pending. The listening pass below has to be done by a person, and recorded in
  `docs/acceptance/records.json`.
- **Status:** gap, until the manual pass is recorded. Then: met.

### The manual pass (listening with a screen reader)

Everything a machine can judge is checked above. What's left is whether the announcements make
sense to a listener. Use NVDA (Windows) with Firefox or Chrome at desktop width, and a phone's
screen reader (TalkBack or VoiceOver) if one is to hand. On the home page, Register, Upload a log,
a leaderboard and a certificate, listen for:

1. **Names read naturally:** fields, buttons and links say what they do, without repeats or codes.
2. **Errors and progress heard once:** a form error, upload progress and "Preview ready" are each
   announced, and not read twice.
3. **Tables make sense:** in a leaderboard, NVDA's table navigation (Ctrl+Alt+arrows) reads each
   cell with its row and column headers.
4. **The certificate:** it is announced by its name, and reading it through makes sense.

Record the result in `docs/acceptance/records.json` under `manual`:

```json
{ "criterion": "AC8", "date": "YYYY-MM-DD", "by": "<who>", "tools": "NVDA 2026.x + Firefox, keyboard only", "result": "pass", "notes": "<anything found>" }
```

A problem found is a gap: fix it (with a test where possible) and record the pass afterwards.
`npm run acceptance` warns when the recorded pass is older than the last change to the site's
pages.

## AC9 — A fresh club installation via `npm run setup` works with no source edits

- **Method:** automated.
- **Evidence:**
  - `scripts/acceptance/fresh-install.node.test.ts` runs setup (with every answer as an option),
    deploy and doctor against the simulated Cloudflare account. The site must answer with its
    version and club name, doctor must find no problem, and every tracked file must hash the same
    before and after, so no source was edited.
  - Setup's own tests: `scripts/ops/setup.node.test.ts` (009).
  - The real installation is the owner's step in [LAUNCH.md](LAUNCH.md).
- **Last result:** passed.
- **Status:** met
