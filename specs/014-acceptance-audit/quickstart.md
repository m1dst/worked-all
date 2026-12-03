# Quickstart: validating the Product Acceptance Audit

## Prerequisites

- `npm ci`, with `../radio-kit` beside the repository;
- `npx playwright install chromium`.

## 1. The register is consistent

```sh
npx vitest run --project admin-node scripts/acceptance/register.node.test.ts scripts/acceptance/status.node.test.ts
```

This checks:
- there are nine criteria, and ACCEPTANCE.md has a section for each;
- every cited file exists;
- the records are well formed;
- the status rules hold.

## 2. The whole audit

```sh
npm run acceptance
```

It finishes in under 30 minutes. It prints nine lines and exits 0 when there are no gaps. AC2 is
"met with a stated exception" once the owner has accepted it in `docs/acceptance/records.json`;
until then it is a gap, by design.

## 3. A gap is reported

Break a check on purpose (for example, put a route in `App.tsx` that isn't in
`tests/acceptance/views.ts`), then run:

```sh
npm run acceptance -- --only AC8 --no-browser
```

AC8 shows "gap", naming `tests/acceptance/views.test.ts`, and the command exits 1. Undo the change
afterwards.

## 4. Each criterion under its own conditions

```sh
npx playwright test -c playwright.acceptance.config.ts tests/acceptance/phone-upload.spec.ts   # AC5: median < 10 s at 360 px, 4× CPU
npx playwright test -c playwright.acceptance.config.ts tests/acceptance/a11y-all.spec.ts       # AC8
npx vitest run --project admin-node scripts/acceptance/fresh-install.node.test.ts             # AC9
npx vitest run --project worker scripts/acceptance/new-contest.test.ts                        # AC3
```

## 5. The manual pass (AC8)

Follow the checklist in `docs/ACCEPTANCE.md` with NVDA and the keyboard only, then add the record
to `docs/acceptance/records.json` (date, tools, result).
