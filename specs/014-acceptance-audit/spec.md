# Feature Specification: Product Acceptance Audit

**Feature Branch**: `014-acceptance-audit`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "Feature 014: product acceptance audit (owner's choice, 2026-12-03: "§13 acceptance audit"). WORKED_ALL_SPEC §13 lists nine product-level acceptance criteria; features 001–013 built the product, but no single place proves each criterion end to end before WAE 2027 opens on 1 January 2027. Deliver an acceptance register, an automated check per criterion where practical (reusing existing tests), fixes or owner-accepted exceptions for gaps, one command that runs the checks and prints the register's status, synthetic data only, nothing outward."

## Context

WORKED_ALL_SPEC §13 sets nine product-level acceptance criteria:

1. **History:** all twelve historical schemes validate and score their fixture logs to golden
   results.
2. **2025 comparison:** if 2025 data is available (D4), WAE 2025 scores match the published
   table, entrant by entrant, with every difference explained.
3. **No code change:** a brand-new contest can be created, previewed against a log, and opened
   without changing code.
4. **Incremental equals full:** incremental scoring equals a full rebuild, for any upload order
   and batch split.
5. **Phone speed:** a 20,000-contact log previews in under 10 s on a mid-range phone, and every
   server batch stays within the Free plan.
6. **Rules pages:** every preset's rules page is generated, readable, and matches its scoring.
7. **Awards and certificates:** "one award per entrant" is respected, and certificates print on
   A4.
8. **Accessibility:** WCAG 2.2 AA across all views, phone to desktop, with contrast passing in
   both themes.
9. **Fresh install:** a fresh club installation works with no source edits.

Features 001–013 each proved their own requirements. Some of that evidence answers a criterion
directly; some answers it only in part, or under different conditions (for example, a desktop
browser rather than a phone). Nobody has yet checked all nine against the product as it will
launch.

There is one known gap. No historical 2022–2025 contest data could be exported (002 T082), so
criterion 2 can't be checked against the 2025 table. 002 used substitute evidence: 41,859 real
2026 club contacts, replayed with every difference attributed.

WAE 2027 opens on 1 January 2027. This feature makes "the product is accepted" a checked,
evidenced statement rather than an assumption, and fixes what the check finds before then.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The owner sees, in one place, whether each acceptance criterion is met (Priority: P1)

Before launch, the owner opens one register. It has an entry for each of the nine criteria:
- what is claimed;
- how it is proved: an automated check, a measured run, or a recorded manual check;
- the evidence: where it is, how to repeat it, when it last ran, and its result;
- its status: met, met with a stated exception, or gap.

The owner can tell at a glance whether the product is ready, and what isn't.

**Why this priority**: the register is the deliverable that answers "are we accepted?". Every
other story feeds it.

**Independent Test**: read the register and check that each criterion has an entry with all four
parts, and that every piece of evidence it cites exists and can be repeated.

**Acceptance Scenarios**:

1. **Given** the register, **When** it is read, **Then** it has exactly nine entries, one per §13
   criterion, each with a claim, a method, evidence (location, how to repeat it, date, result) and
   a status.
2. **Given** an entry cites existing evidence from an earlier feature, **When** that evidence is
   followed, **Then** it exists and proves the claim under the criterion's own conditions, or the
   entry says how it differs and what was added.
3. **Given** a criterion that can't be met before launch, **When** its entry is read, **Then** it
   says "met with a stated exception": the reason, the substitute evidence, and that the owner
   accepted it.

---

### User Story 2 - One command checks every automatable criterion (Priority: P1)

A maintainer runs one command. It runs the automated checks behind each criterion, then prints
the status table: criterion, method, result, and the date of the last manual check where there
is one. It exits non-zero when any criterion is a gap.

**Why this priority**: the register goes stale unless it can be re-checked cheaply after every
change before launch.

**Independent Test**: run the command on the current product. Every automated criterion shows
its result. Break one automated check on purpose: the command reports that criterion as a gap and
exits non-zero.

**Acceptance Scenarios**:

1. **Given** the product as committed, **When** the acceptance command runs, **Then** it prints
   one line per criterion with its status, and it exits 0 only if no criterion is a gap.
2. **Given** a criterion's automated check fails, **When** the command runs, **Then** that
   criterion is "gap", the failing check is named, and the command exits non-zero.
3. **Given** a criterion that depends on private data not present on this computer (criterion 2),
   **When** the command runs, **Then** that criterion reports "not available here", with its
   recorded exception. That is not a failure.
4. **Given** a criterion that has a manual part (criterion 8's keyboard and screen-reader pass),
   **When** the command runs, **Then** it shows the date and result of the last recorded manual
   check, and warns when that is older than the last change to the site's pages.

---

### User Story 3 - Every criterion is proved under its own conditions (Priority: P1)

Each criterion is checked as §13 states it, not a near version of it:
- **Criterion 5:** the preview runs at a phone's width with a phone's slower processor
  (throttled), using a 20,000-contact log.
- **Criterion 8:** covers every view at phone and desktop widths, in the light and the dark theme.
- **Criterion 4:** uses randomised upload orders and batch splits.
- **Criterion 9:** a fresh installation, from a clean copy of the code, with no source edit.

Where an earlier feature's test already proves the criterion as stated, the register links to it.
Where it doesn't, this feature adds the missing check.

**Why this priority**: evidence gathered under easier conditions can hide exactly the problems the
criteria exist to catch, such as a slow phone, the dark theme or an unusual batch split.

**Independent Test**: for each criterion, run its check and confirm it uses the stated conditions.

**Acceptance Scenarios**:

1. **Given** criterion 5's check, **When** it runs, **Then** a 20,000-contact log previews in under
   10 s at phone width with the processor slowed as a mid-range phone's, and every server batch of
   the upload stays within the Free plan's time per request.
2. **Given** criterion 8's check, **When** it runs, **Then** every view (a list kept with the
   check, failing if a new view is missing from it) passes the automated WCAG 2.2 AA rules at phone
   and desktop widths in both themes. A manual keyboard and screen-reader pass is recorded in the
   register.
3. **Given** criterion 9's check, **When** it runs, **Then** a clean copy of the code installs
   against a simulated account with no file in the code changed (proved by comparing the copy
   before and after). The real installation remains 013's owner step.
4. **Given** criterion 7's check, **When** it runs, **Then** an entrant who wins on two boards of a
   contest with "one award per entrant" gets one award only, the next entrant takes the other, and
   every certificate kind prints on exactly one A4 page.

---

### User Story 4 - Gaps are fixed, or accepted explicitly (Priority: P2)

When a check finds the product short of a criterion, the gap is fixed in this feature, with a test
that would have caught it. If it can't be fixed before launch, it is recorded as an exception the
owner accepts, with the reason and a follow-up.

**Why this priority**: an audit that only reports isn't enough. But some gaps (criterion 2's
missing data) are outside the product's control.

**Independent Test**: for every gap found during the audit, there is either a fix with its
regression test, or an exception entry with the owner's acceptance.

**Acceptance Scenarios**:

1. **Given** a gap found by a new check, **When** it is fixed, **Then** the check passes, and a
   regression test in the owning area fails without the fix.
2. **Given** a gap that can't be fixed before launch, **When** the register is read, **Then** the
   entry is "met with a stated exception", naming the owner's acceptance and the follow-up.

---

### Edge Cases

- **No historical data:** criterion 2's data is absent everywhere today.
  - The register records the exception with 002's substitute evidence.
  - If data later appears under the private data folder, the same check runs it. Its output never
    enters the repository.
- **Slow or busy machines:** timings vary between machines.
  - Timing checks record the machine profile used and repeat the measurement, using the median.
  - A result within 10% of a limit is reported as "met, close to the limit", not hidden.
- **A view added later:** criterion 8's list of views fails the check when the site gains a page
  that isn't on the list.
- **Stale manual checks:** a manual check is stale once the site's pages change after it. The
  command warns but doesn't fail, because a manual pass can't run in CI.
- **Private or personal data:** none is written to the register, the command's output or the
  repository. Criterion 2's results, if ever run, stay in the private folder.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: An acceptance register MUST list the nine WORKED_ALL_SPEC §13 criteria, each with:
  - the claim, in the criterion's own words;
  - the method: automated, measured or manual;
  - the evidence: location, how to repeat it, last run date and result;
  - the status: met, met with a stated exception, or gap.
- **FR-002**: Where an existing test already proves a criterion under its stated conditions, the
  register MUST cite it rather than duplicate it. Where existing evidence differs from the stated
  conditions, the entry MUST say how, and a check under the stated conditions MUST be added.
- **FR-003**: Criterion 1 MUST be checked by validating and scoring all twelve historical scheme
  presets against their hand-computed golden fixtures.
- **FR-004**: Criterion 2 MUST:
  - run the WAE 2025 comparison only when the private data exists on the computer, and report
    "not available here" otherwise;
  - attribute every difference to today's data and conventions (D11) or to a bug;
  - never write private data or its results into the repository.

  Until data exists, its status MUST be "met with a stated exception", citing 002's substitute
  evidence and the owner's acceptance.
- **FR-005**: Criterion 3 MUST be checked end to end:
  - a new contest created from scratch, with no preset copied verbatim;
  - checked, and previewed against a log;
  - registered, published, and opened;
  - with no file in the code changed.
- **FR-006**: Criterion 4 MUST be checked by a property test: randomised upload orders and batch
  splits, with stored scores compared to a full rebuild.
- **FR-007**: Criterion 5 MUST be checked in a browser at phone width with the processor slowed to
  a mid-range phone profile (stated in the register):
  - a 20,000-contact log reaches the preview in under 10 s (median of repeated runs);
  - every server batch of its upload stays within the Free plan's time per request.
- **FR-008**: Criterion 6 MUST be checked by generating every preset's rules page and comparing it
  with its approved golden text, and by confirming every preset has one.
- **FR-009**: Criterion 7 MUST be checked:
  - "one award per entrant" holds across boards;
  - certificates of each kind print on exactly one A4 page.
- **FR-010**: Criterion 8 MUST be checked against a maintained list of every view:
  - automated WCAG 2.2 AA rules at phone and desktop widths in light and dark themes, including
    contrast;
  - a check that fails when a view exists that isn't on the list;
  - a manual keyboard and screen-reader pass, recorded in the register with its date and the
    assistive technology used.
- **FR-011**: Criterion 9 MUST be checked by installing a clean copy of the code against a
  simulated account, with no source edit (proved by comparing the copy's files before and after).
  It must reach a working site in the simulation.
- **FR-012**: One acceptance command MUST:
  - run the automated checks;
  - print the register's status table, one line per criterion;
  - report "not available here" for checks whose private data is absent;
  - warn about manual checks older than the last change to the site's pages;
  - exit non-zero when any criterion is a gap.
- **FR-013**: Every gap found MUST be either fixed in this feature, with a regression test in the
  owning area, or recorded as an owner-accepted exception with its reason and follow-up.
- **FR-014**: Nothing in this feature MUST touch a real account, push, tag or deploy (013 FR-010).
  The repository MUST contain only synthetic data, and the Free-plan budgets MUST be unchanged.

### Key Entities

- **Acceptance criterion**: one of the nine §13 statements. It has a number, the claim, and its
  stated conditions.
- **Evidence**: proof of a criterion. It has:
  - a kind: an automated check, a measured run or a manual check;
  - where it lives, and how to repeat it;
  - its last run (date, machine profile for timings, result).
- **Register entry**: a criterion, its evidence, its status, and any exception (reason, substitute
  evidence, owner acceptance, follow-up).
- **View list**: every page of the site that criterion 8 covers. The check keeps it complete.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All nine criteria have a register entry with a method, repeatable evidence and a
  status. None is left without evidence.
- **SC-002**: After this feature, at least eight of nine criteria are "met", and any other is "met
  with a stated exception" accepted by the owner. None is a gap.
- **SC-003**: The acceptance command re-checks every automatable criterion in under 30 minutes on
  the development computer, and reports a deliberately broken check as a gap.
- **SC-004**: A 20,000-contact log previews in under 10 s at phone width with the processor slowed
  to the stated mid-range profile (median of at least 3 runs).
- **SC-005**: 100% of the site's views pass automated WCAG 2.2 AA checks at phone and desktop
  widths in both themes, and a manual keyboard and screen-reader pass is recorded.
- **SC-006**: Every gap found during the audit is closed by a fix with a regression test, or by
  an accepted exception (0 open gaps at the end).

## Assumptions

- **Criterion 2:**
  - No 2022–2025 contest data exists to export (002 T082). 002's replay of 41,859 real 2026 club
    contacts, with every difference attributed, is the substitute evidence.
  - The owner is asked to accept this exception explicitly in the register.
- **"Mid-range phone":** a desktop browser at phone width, with its processor slowed 4×, which is
  a common emulation of a mid-range phone. The register states the profile, and a real-phone run
  can be added later as extra evidence.
- **"Within the Free plan":** each server batch stays within the 10 ms CPU limit per request.
  Earlier features' benchmark budget of ≤ 8 ms median per batch is used as the check's limit.
- **"All views":** every page an entrant, visitor or organiser can open in the site, including
  the playground, certificates and error pages. Organiser tools that have no web page are out of
  scope for criterion 8.
- **Manual checks:**
  - the keyboard and screen-reader pass is done by the maintainer with a common screen reader (for
    example NVDA on Windows), and recorded with its date;
  - it can't run in CI, so the command reports its date and warns when it's stale.
- **Dependencies:** 002 and 003 (engine, presets, golden fixtures), 005 (uploads, property tests,
  the substitute real-data replay), 006 (site, accessibility checks), 007 (awards, certificates),
  008 (contest creation and preview), 009 (setup and the fake account), 010 (playground) and 013
  (launch readiness).
