# Quickstart: validating organisers in the site

All steps use a local installation and synthetic callsigns.

## 1. First organiser

```sh
npm run dev                                   # local worker + web
# register M0AAA and M0BBB in the site, then:
npm run admin -- organisers add M0AAA --reason "first organiser"
npm run admin -- organisers list
```

**Expected:**
- M0AAA sees an "Organiser" link after signing in. M0BBB doesn't.
- M0BBB opening `/organiser` gets "not available".

## 2. Approvals

1. As M0BBB, request an alias.
2. As M0AAA, open `/organiser`.

**Expected:**
- "Organiser, 1 waiting" appears.
- Approve it with a reason. The audit row is `alias.approve` with actor `organiser:M0AAA`.
- Issue a recovery code for M0BBB. The code is shown once and redeems at `/recover`.

## 3. Contests

1. In `/organiser/contests/new`, paste `contests/presets/monthly-2028.json` with a changed id.
2. Check it, preview it, save it as a draft, then publish it (typing the id).
3. Amend one rule: the diff is shown, and a reason and the typed id are required.
4. (Optional) with the scheduled jobs stopped, make an overdue step now.

**Expected:**
- The `contests` row and audit rows match `npm run admin -- contest draft|publish|amend` on a copy
  of the database (parity test `organisers/parity.test.ts`).

## 4. Organisers and email

```sh
# optional: bind EMAIL in wrangler.dev config and set ORGANISER_EMAIL_FROM
```

**Expected:**
- M0AAA makes M0BBB an organiser. Both see a notice, and email is sent when it is set up.
- M0BBB can't remove M0AAA if M0AAA is the last organiser; with two organisers, removal works.
- After removal, M0BBB's next request to `/organiser` is refused.
- `npm run admin -- organisers remove M0AAA --force --reason "test"` removes even the last
  organiser.

## 5. Tests

```sh
npx vitest run --project worker apps/worker/test/organisers
npx vitest run --project admin-node scripts/admin/organisers
npx vitest run --project web apps/web/src/organiser
npx playwright test tests/e2e/organiser.spec.ts
npx playwright test tests/acceptance/a11y-checklist.spec.ts
```
