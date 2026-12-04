# Quickstart: validating the checklist automation

Run from PowerShell with the `L:` path. The acceptance Playwright config starts its own server on
synthetic data.

## 1. The new checks on every view

```text
npx playwright test --config playwright.acceptance.config.ts tests/acceptance/a11y-checklist.spec.ts
```

Expected: both projects pass. Each prints the views checked (28), the elements examined per
check, and 0 failures. The self-checks (one per check) pass, which means each planted failure was
caught.

## 2. AC8 in the audit

```text
npm run acceptance            # with a browser: AC8 runs a11y-all and a11y-checklist
npm run acceptance -- --no-browser
```

Expected: AC8's automated checks pass; AC8 is still a gap (no manual record). AC2 stays a gap;
nothing new. `scripts/acceptance/status.node.test.ts` shows AC8 met with a synthetic manual record.

## 3. Nothing else changed

```text
npm run typecheck; npm run lint; npm test; npm run build
npx playwright test             # the e2e suite, including a11y.spec.ts and keyboard.spec.ts
```

## 4. Records

- `specs/019-a11y-checklist-automation/findings.md`: every finding with its fix (or the owner's
  decision).
- docs/ACCEPTANCE.md AC8: each check listed against the manual step it replaces; the manual pass is
  the listening pass only.
