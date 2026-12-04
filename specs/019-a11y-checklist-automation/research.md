# Research: Automate the AC8 manual checklist

Survey on 2026-12-04 at `dd7b04c`.

## R1. Where the checks run

- **Decision:** a new acceptance spec, `tests/acceptance/a11y-checklist.spec.ts`, in the existing
  acceptance Playwright config (projects `desktop-chromium` and `phone-chromium`, 360 px). It
  reuses 014's setup (contests, a signed-in entrant, results, certificates, a Bingo contest, an
  archive), moved out of `a11y-all.spec.ts` into `tests/acceptance/sweep-setup.ts` so both specs
  build the same data. Page-level checks live in `tests/e2e/a11y-checklist.ts`, beside 014's
  `a11y-helpers.ts`. AC8's entry in `scripts/acceptance/criteria.ts` gains the spec.
- **Rationale:** the views, setup, both widths and the audit wiring already exist; a second sweep
  over the same list keeps "every view" true by construction (`views.node.test.ts` already fails
  when a route is missing from the list).
- **Alternatives:** adding the checks into `a11y-all.spec.ts` (one long test; a failure in one
  kind of check would hide the others); unit tests on components (can't see focus, layout or
  landmarks as a browser renders them).

## R2. Using axe's accessible-name and table logic

- **Decision:** names, landmarks, headings and table headers use axe rules run by id, including
  best-practice rules that 014's tag-based run leaves out: `page-has-heading-one`,
  `heading-order`, `landmark-one-main`, `landmark-no-duplicate-banner`,
  `landmark-no-duplicate-contentinfo`, `region`, `label`, `button-name`, `select-name`,
  `link-name`, `td-has-header`, `th-has-data-cells`, `td-headers-attr`, `aria-dialog-name`. Each
  check reports axe's `passes` node count as "elements examined" (FR-015). Two things axe doesn't
  check are measured directly: exactly one `h1` (axe allows more), one each of banner, navigation
  and contentinfo, and every data table's caption or accessible name.
- **Rationale:** computing accessible names correctly is axe's job; reimplementing it would be a
  second, weaker copy. Best-practice rules are named explicitly so they don't change meaning when
  axe adds tags.

## R3. Keyboard: skip link, order, visibility, traps, not obscured

- **Decision:** one Tab walk per view, per theme, per width:
  1. Press Tab: the active element must be the skip link and visible (in the viewport, non-zero
     size). Press Enter: the active element must be the `main h1` (or inside `main` with the h1 as
     its target).
  2. From the top, press Tab up to N + 5 times (N = the visible, enabled, non-negative-tabindex
     focusable elements). Record each focused element.
  3. **Visible focus:** for each, compare its computed outline, box shadow, border and background
     focused vs. after `blur()`. At least one must differ. Where the indicator is an outline or
     border with a solid colour, its contrast against the background behind it must be ≥ 3:1.
  4. **Order:** consecutive positions must not go backwards by more than one row (8 px tolerance
     on the top edge), except a move into a different landmark, which may start a new region (for
     example from the header's navigation into main).
  5. **No trap:** the walk must reach every recorded focusable element and come back to the start
     (the document or the skip link), so no element holds focus.
  6. **Not obscured (2.4.11):** for each focused element, no element with `position: fixed` or
     `sticky` (other than the element itself or its ancestors) covers its whole box.
- **Rationale:** Tab order and focus visibility depend on rendering and the theme (focus colours
  differ by theme), so this runs in both themes at both widths. Long pages: the walk is bounded by
  N + 5 presses.
- **Alternatives:** comparing the DOM order to the visual order (misses CSS reordering, which is
  what goes wrong).

## R4. Form errors

- **Decision:** a `FORMS` list in `tests/acceptance/forms.ts`: the view, the submit control, and how
  to provoke one error with synthetic input (for example, a malformed callsign on Register, a wrong
  key on Sign in, an empty file on Upload). After submitting, the error counts as announced when
  either:
  - its text is inside an element with `role="alert"`, `role="status"` or `aria-live`; or
  - the offending field has `aria-invalid="true"` and its `aria-describedby` includes the message.

  Native constraint validation (`required`, `pattern`) counts too when the field is `:invalid`
  after submit, because browsers announce their own validation messages. One self-check removes
  the live region from a planted error and sees the check fail.
- **Rationale:** six forms from the manual pass: register, sign in, recover, upload, add a
  contact, enter a contest.

## R5. The access-key dialog

- **Decision:** after registering (synthetic callsign) the dialog shows the new key. The check
  presses Tab and Shift+Tab 2 × M times (M = its focusable elements): focus must stay inside
  `[role="dialog"]`/`dialog`. After confirming, focus must be on an element in `main` (not the
  body). The dialog is radio-kit's `KeyDialog`; a fix there is a local kit commit (spec FR-016).

## R6. Live regions during upload

- **Decision:** on `/upload`, record the active element, choose a synthetic 300-contact log, and
  start the upload. Each progress message and "Preview ready" (or the "Uploaded" result) must be
  inside a polite live region (`aria-live="polite"` or `role="status"`) present before the text
  changes (a live region added together with its text is often not announced), and the active
  element must be unchanged except by the user's own click.

## R7. Certificates

- **Decision:** one-page A4 printing is already proven by AC7's `tests/acceptance/certificates.spec.ts`
  (both kinds, landscape). This feature adds only the accessible name: the certificate region
  (`article`, `figure` or `role="document"`) has a name that includes the award's title. The AC8
  section cites the AC7 test for the print half.

## R8. Reflow, text spacing, text resize

- **Decision:**
  - **Reflow (1.4.10):** a third viewport, 320 × 640, in the checklist spec (not a new project).
    The page's scroll width must not exceed 320. Any element wider than the viewport must be a
    `table` inside an ancestor with `overflow-x: auto|scroll`.
  - **Text spacing (1.4.12):** a context with `bypassCSP: true` (the site's CSP refuses injected
    style tags; this is test-only) injects WCAG's bookmarklet values with `!important`. No element
    containing text may clip it: for elements with `overflow` hidden or clip, `scrollHeight` or
    `scrollWidth` must not exceed the client size by more than 1 px.
  - **Resize (1.4.4):** the desktop viewport halved with `deviceScaleFactor: 2` (1280 → 640 CSS px),
    which is what 200% browser zoom does. The clipping test applies, the page doesn't scroll
    sideways, and every control visible at 100% is still visible (by accessible role and name).
- **Rationale:** text-only zoom isn't available in Chromium automation; full-page zoom is the common
  user setting and the usual test. 014 checked sideways scrolling at 320 px for some views only;
  this covers all 28.

## R9. Self-checks

- **Decision:** one self-check per check (FR-014), on `/help` or `/register`, changing the page
  through the DOM (the CSP refuses style tags in the normal context): remove the skip link's
  focus target; set `outline: none` and `box-shadow: none` on focus; add a fixed element over a
  focused field; give a second `h1`; remove a label; strip a live region; remove a table's
  caption and headers; add a 500 px wide `div`; put text in a fixed-height `overflow: hidden` box.
  Each must make its check fail with the view and element named.

## R10. Findings and fixes

- **Decision:** findings go in `specs/019-a11y-checklist-automation/findings.md` (view, element,
  rule, fix, commit). A fix that changes only markup, ARIA, focus styles or CSS layout to meet the
  rule is made directly. One that changes what people see or do in other ways (wording, moving or
  removing a control) is put to the owner first, and the check is left failing (or marked as
  expected to fail, with the finding) until the owner decides.

## R11. The manual pass that remains

- **Decision:** docs/ACCEPTANCE.md's AC8 manual pass becomes a listening pass: with NVDA (desktop)
  and, if to hand, TalkBack or VoiceOver, on a short list of views (home, register, upload,
  a leaderboard, a certificate), confirm that announcements make sense: names read naturally,
  errors and progress are heard once, and tables read with their headers. Every machine-checked
  step is listed with its check.
