# Feature Specification: Automate the AC8 manual checklist

**Feature Branch**: `019-a11y-checklist-automation`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "Feature 019: automate the AC8 manual checklist (picked by the owner on 2026-12-04, after being told that AC8's automated checks already exist from 014: axe WCAG 2.2 AA, 24 px targets and measured contrast on all 28 views × 2 themes × 2 widths, all passing; AC8 is a gap only because the manual keyboard and screen-reader pass in docs/ACCEPTANCE.md isn't recorded). Turn everything in that 7-step manual pass that a machine can check into tests run on every view in tests/acceptance/views.ts, in both themes and at both widths where it matters: (1) the skip link is the first Tab stop and moves focus to the main heading; (2) Tab order follows the visual order, focus is always visible, nothing traps focus, and focus is never hidden behind sticky content (WCAG 2.2 2.4.11 Focus Not Obscured); (3) exactly one h1, no skipped heading levels, and the banner, navigation, main and contentinfo landmarks; (4) every form field has an accessible name, errors are announced (live region or aria-describedby with aria-invalid) when they appear, and the access-key dialog traps focus until confirmed and returns it; (5) data tables have captions and header cells associated with data cells; (6) upload progress and 'Preview ready' are announced through live regions without moving focus; (7) a certificate has an accessible name and prints on one A4 page. Also add the WCAG 2.2 AA criteria axe doesn't cover: reflow at 320 CSS px with no two-dimensional scrolling except data tables (1.4.10), text spacing overrides without loss of content (1.4.12), 200% text resize without loss (1.4.4), and target size already exists. Each check is proven by a planted failure (self-check), like 014's contrast self-checks. Any real problem found in the site is fixed in the site, with the check as its test, and listed; a fix that changes what people see or do beyond accessibility is put to the owner first. The manual pass in docs/ACCEPTANCE.md shrinks to what needs a person: listening with a screen reader (NVDA, and TalkBack or VoiceOver) for sensible announcements. AC8 stays a gap until the owner records that pass; the acceptance audit's evidence for AC8 lists the new checks. Constraints: Worked All only (no kit or War Machines change unless a kit web component has the problem, then a local kit commit); synthetic data; no push or deploy; existing tests stay green; Free-plan and constitution unchanged."

## Context

Acceptance criterion AC8 asks that every view of the site meets WCAG 2.2 AA, from phone to
desktop, with contrast passing in both themes (constitution IX). Feature 014 automated the parts
a rule engine can judge: an axe audit, 24 × 24 px targets and measured contrast run on all 28
views, in both themes, at desktop and phone width. All 112 of those checks pass.

AC8 still shows as a gap, because docs/ACCEPTANCE.md also asks for a seven-step manual pass with
the keyboard and a screen reader, and nobody has recorded one. Much of that pass doesn't need a
person: whether the skip link comes first, whether there is one main heading, whether every field
has a name, whether a dialog keeps focus, whether a table has headers. A machine can check those
on every view, every time the site changes, which a person can't.

This feature automates everything in the manual pass that a machine can check reliably. It also
adds the WCAG 2.2 AA checks axe doesn't make: reflow, text spacing, text resize and focus not
hidden. What's left for a person is listening: whether a screen reader's announcements make
sense. The owner records that pass, and AC8 becomes met.

## Clarifications

### Session 2026-12-04

- Q: Which feature next? → A: an accessibility pass. The owner was then told the automated AC8
  checks already exist, and chose to automate the manual checklist.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Keyboard users can always get around (Priority: P1)

A keyboard user opens any page. The first Tab shows "Skip to content", and Enter takes them to the
page's main heading. Tabbing moves through the page in the order it reads, the focused control is
always visibly marked and never hidden under a sticky header, and focus never gets stuck.

**Why this priority**: keyboard access is the base every assistive technology builds on, and
these are the steps of the manual pass that fail most often when a page changes.

**Independent Test**: run the keyboard checks on every view. Plant a page whose skip link is
second, whose focus ring is removed, whose focused control sits under the sticky header, or that
traps focus: each check fails and names the view and the problem.

**Acceptance Scenarios**:

1. **Given** any view, **When** the first Tab is pressed, **Then** the skip link has focus and is
   visible; **When** Enter is pressed, **Then** focus is on the main heading.
2. **Given** any view, **When** Tab is pressed through every focusable element, **Then** each one
   gets a visible focus indicator, the order follows reading order (top to bottom, then left to
   right within a row), and the sequence comes back round to the start without getting stuck.
3. **Given** any view at either width, **When** an element has focus, **Then** no part of the
   site's own sticky content covers it entirely.

---

### User Story 2 - Pages and forms are well described (Priority: P1)

A screen-reader user lists a page's headings and landmarks: there is exactly one main heading, the
levels don't skip, and the banner, navigation, main content and footer are all there. On a form,
every field is announced by its name. When a form shows an error, it is announced, and the field
is marked invalid. The access-key dialog keeps focus until confirmed and then returns it.

**Why this priority**: steps 3 and 4 of the manual pass; they decide whether a screen-reader user
can find their way and fill in a form.

**Independent Test**: run the structure and form checks. Plant a second main heading, a skipped
level, a missing landmark, an unnamed field, a silent error or a dialog that lets focus escape:
each fails.

**Acceptance Scenarios**:

1. **Given** any view, **Then** it has exactly one level-1 heading, no heading level is skipped
   going down, and it has one each of banner, navigation, main and contentinfo.
2. **Given** a form (register, sign in, recover, upload, add a contact, enter a contest), **Then**
   every field, button and choice has an accessible name.
3. **Given** a form submitted with a mistake, **When** the error appears, **Then** it is in an
   announced region, or the field is marked invalid and described by the message.
4. **Given** the access-key dialog is open, **When** Tab and Shift+Tab are pressed repeatedly,
   **Then** focus stays inside it; **When** it is confirmed, **Then** focus returns to an element
   in the page's main content, not to the page itself.

---

### User Story 3 - Tables, live updates and certificates are announced (Priority: P2)

A screen-reader user moves through a leaderboard, the entrant grid or the upload preview table:
each table has a caption, and every data cell is tied to its headers. While a log uploads, the
progress and "Preview ready" are announced without focus moving. A certificate is announced by its
name and prints on one A4 page.

**Why this priority**: steps 5–7 of the manual pass; they affect fewer views.

**Independent Test**: run the table, live-region and certificate checks. Plant a table without a
caption or headers, a status message outside any live region, or a certificate that prints on two
pages: each fails.

**Acceptance Scenarios**:

1. **Given** any data table on any view, **Then** it has a caption (or an accessible name) and
   every data cell has at least one associated header.
2. **Given** a log is uploading, **When** progress changes and the preview is ready, **Then** both
   messages are in a polite live region, and focus doesn't move.
3. **Given** a certificate, **Then** it has an accessible name, and printed on A4 it is one page.

---

### User Story 4 - Text can be resized and spaced; pages reflow (Priority: P2)

A user with low vision enlarges text to 200%, or applies their own text spacing, or uses a
320-pixel-wide window. Nothing is cut off or overlaps, and only data tables scroll sideways.

**Why this priority**: WCAG 2.2 AA criteria (1.4.4, 1.4.10, 1.4.12) that the existing checks don't
cover; 014 checked only that pages don't scroll sideways at 320 px for some views.

**Independent Test**: run the three checks on every view. Plant text in a fixed-height box that
clips when spaced or enlarged, or a wide element outside a table: each fails.

**Acceptance Scenarios**:

1. **Given** any view at 320 CSS px wide, **Then** the page doesn't scroll sideways, and only data
   tables (in their own scroll area) are wider than the window.
2. **Given** any view with WCAG's text-spacing values applied (line height 1.5, paragraph spacing
   2, letter spacing 0.12, word spacing 0.16), **Then** no text is clipped or hidden.
3. **Given** any view with text at 200%, **Then** no text is clipped or hidden, and no control is
   lost.

---

### User Story 5 - The owner's manual pass is short and recorded (Priority: P3)

The owner reads docs/ACCEPTANCE.md's AC8 section: it lists what the machine now checks, and the
manual pass asks only for what needs a person, listening with a screen reader. The acceptance
audit names the new checks as AC8's evidence. Once the owner records the pass, AC8 is met.

**Why this priority**: it turns the automation into a smaller job for the owner; it changes no
page.

**Independent Test**: read the AC8 section and the audit's evidence list; record a synthetic pass
in a test copy of the records and see AC8 reported as met.

**Acceptance Scenarios**:

1. **Given** the AC8 section, **Then** every automated check is listed with the step it replaces,
   and the manual pass lists only the listening checks.
2. **Given** the acceptance audit, **When** it runs with a browser, **Then** the new checks run as
   part of AC8; **When** no manual pass is recorded, **Then** AC8 is still a gap.

---

### Edge Cases

- **Views without a form, table or dialog**: those checks pass with nothing to check; the sweep
  reports how many elements each check examined, so an empty sweep can't hide a broken selector.
- **Hidden or off-screen focusable elements** (closed menus, the skip link before focus): elements
  that aren't rendered are skipped; the skip link is expected to become visible on focus.
- **Data tables wider than 320 px**: allowed to scroll sideways inside their own region (WCAG
  1.4.10's exception for content that needs two dimensions); the page itself must not.
- **Reading order in multi-column layouts at desktop width**: the order check compares rows top to
  bottom and, within a row, left to right; small vertical differences within a row (a few pixels)
  count as the same row.
- **Elements partly under a sticky header**: WCAG 2.4.11 (AA) fails only when the focused element
  is *entirely* hidden; partly covered passes AA.
- **The certificate's print check** uses the browser's own print-to-PDF at A4; a browser that
  can't print is a test failure, not a skip.
- **A check that can't decide** (for example, focus styles drawn only by an image): it fails and
  names the element, rather than passing silently.
- **A fix that changes what people see or do beyond accessibility** (for example, moving a control,
  rewording a button): put to the owner before it is made.

## Requirements *(mandatory)*

### Functional Requirements

**Keyboard (manual steps 1–2)**

- **FR-001**: On every view, the first Tab MUST focus a visible skip link, and activating it MUST
  move focus to the main heading.
- **FR-002**: On every view, Tabbing MUST visit every focusable element in reading order, each
  with a visible focus indicator, and MUST cycle back to the start without trapping (dialogs
  excepted, FR-007).
- **FR-003**: On every view, at both widths, no focused element MUST be entirely hidden by the
  site's sticky content (WCAG 2.2 2.4.11).

**Structure and forms (manual steps 3–4)**

- **FR-004**: Every view MUST have exactly one level-1 heading, no skipped heading levels, and one
  each of the banner, navigation, main and contentinfo landmarks.
- **FR-005**: Every form control on every view MUST have an accessible name.
- **FR-006**: Every form error that appears after submitting MUST be announced: in a live region,
  or by marking the field invalid and describing it with the message.
- **FR-007**: The access-key dialog MUST keep focus inside it until confirmed, and MUST return
  focus to the page when closed.

**Tables, live updates, certificates (manual steps 5–7)**

- **FR-008**: Every data table MUST have a caption or accessible name, and every data cell at
  least one associated header.
- **FR-009**: Upload progress and "Preview ready" MUST be announced through a polite live region,
  without moving focus.
- **FR-010**: Every certificate MUST have an accessible name and MUST print on exactly one A4
  page.

**WCAG 2.2 AA criteria axe doesn't cover**

- **FR-011**: At 320 CSS px wide, no view MUST scroll sideways; only data tables, inside their own
  scroll region, may be wider than the window (1.4.10).
- **FR-012**: With WCAG's text-spacing values applied, no text on any view MUST be clipped or
  hidden (1.4.12).
- **FR-013**: With text at 200%, no text MUST be clipped or hidden and no control lost, on any
  view (1.4.4).

**Proof, fixes and records**

- **FR-014**: Each check MUST be proven by a planted failure (a self-check) that it catches, as
  014's contrast self-checks do.
- **FR-015**: Each check MUST report how many elements it examined on each view.
- **FR-016**: Any problem the checks find in the site MUST be fixed in the site, with the check as
  its test, and listed in this feature's records. A fix that changes what people see or do beyond
  accessibility MUST be put to the owner first. A problem in a radio-kit web component is fixed in
  a local kit commit.
- **FR-017**: docs/ACCEPTANCE.md's AC8 section MUST list each new check with the manual step it
  replaces, and its manual pass MUST be reduced to what needs a person (listening with a screen
  reader, on desktop and, if to hand, a phone).
- **FR-018**: The acceptance audit MUST run the new checks as part of AC8's automated evidence.
  AC8 MUST stay a gap until a manual pass is recorded.
- **FR-019**: Existing tests MUST stay green. All data MUST be synthetic. Nothing is pushed or
  deployed.

### Key Entities

- **View**: one entry in the site's list of views (route, name, what it needs set up); all 28 are
  checked.
- **Check**: one automated test of one checklist step or WCAG criterion, with its self-check and
  the count of elements it examined.
- **Finding**: a problem a check found in the site: the view, the element, the rule, and the fix.
- **Manual pass record**: the owner's dated record that the listening pass was done, in the
  acceptance records.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All 28 views pass every new check, in both themes and at both widths where the check
  depends on them.
- **SC-002**: 100% of the checks catch their planted failure.
- **SC-003**: Of the manual pass's 7 steps, every part a machine can check is automated; the
  manual pass that remains has only listening checks, and fits on one screen of the AC8 section.
- **SC-004**: Every problem found is fixed in the site and listed; 0 open findings remain.
- **SC-005**: The acceptance audit reports no new gap, and reports AC8 as met once a manual pass
  is recorded (shown with a synthetic record in a test).
- **SC-006**: Every existing test still passes.

## Assumptions

- The views, setup and both widths come from 014's sweep (`tests/acceptance/views.ts`, desktop and
  a 360 px phone). Reflow is checked at 320 px, WCAG's own width.
- Themes matter only for the keyboard walk (focus visibility and focus not hidden, since colours
  and sticky backgrounds differ by theme); structure, names and tables are theme-independent and
  checked once per width.
- "Visible focus indicator" means a change in outline, border, box shadow or background between
  the focused and unfocused element, with the indicator's contrast against its surroundings at
  least 3:1 where it can be measured.
- Reading order is judged from on-screen positions; elements deliberately placed out of order
  (none are known) would be listed with a reason.
- The access-key dialog is radio-kit's; if it has a problem, the fix is a local kit commit.
- Out of scope: screen-reader announcements themselves (that is the owner's listening pass),
  WCAG AAA criteria, and pages outside the site (emails, printed rules).
