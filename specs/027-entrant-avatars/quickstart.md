# Quickstart: checking entrant avatars (027)

## Prerequisites

- The repository is installed (`npm ci`), with radio-kit v0.5.0 (the `image` module, research R3).
  The test harness and the local server apply migrations, including `0015_avatars.sql`.
- Test pictures are synthetic and committed under `tests/fixtures/avatars/` (see step 1). No real
  photo of a person is committed.

## 1. Synthetic checks

```text
(in radio-kit) npm test -- src/image                  # inspectRaster accepts and refuses
npm test -- apps/worker/test/avatars                  # save, limits, approve/reject/remove, serving, deletion
npm test -- apps/worker/test/public                   # versions on boards, entrant page and results
npm test -- scripts/entrants                          # the avatars commands
npm test -- apps/web/src/avatar                       # badge, editor maths, previews, account page
```

**Expected:** all pass. Among them:

- **Refused uploads** (SC-003): a renamed PDF, an HTML page, an SVG, a GIF, a PNG with a `tEXt` or
  `eXIf` chunk, an APNG, a JPEG with an `APP1` EXIF block holding a GPS position, a JPEG with bytes
  after `EOI`, a WebP in the extended (`VP8X`) format, a 255 × 256 picture, a 48,001-byte large
  rendition, a body of 80,001 bytes, and a data URI whose declared type differs from its bytes.
  Each gets its own message, and nothing is stored or audited.
- **Hidden details removed** (SC-004): the editor's output for a fixture JPEG carrying EXIF
  (camera, date, GPS) passes `inspectRaster`, which proves no `APP1` segment is left.
- **Who can do what** (SC-005): another entrant, a signed-out visitor and a suspended entrant can't
  save, withdraw, remove, or see a waiting photo; an entrant can't reach any `/organiser/avatars`
  route.
- **Races**: approving a photo replaced after the list was read answers 409 and changes nothing.
- **Serving**: the public picture has `nosniff`, `default-src 'none'`, the checked type, a
  site-chosen file name, and a year's cache only with the current version.
- **Budget** (SC-006): a board of 200 entrants with photos is built with the same number of D1
  queries as without.

## 2. End-to-end (browser)

```text
npm run test:e2e -- tests/e2e/avatars.spec.ts
```

Runs on the e2e server (`scripts/e2e-server.ts`, local D1) on desktop and phone sizes:

1. A new entrant sees their badge (three characters) in the header, on the entrant page and on the
   leaderboard.
2. They choose `tests/fixtures/avatars/wide.jpg`, zoom, drag, turn once, and see both previews
   change; Cancel leaves everything as it was.
3. They save: the account page shows "Waiting for approval" with the photo; the public pages still
   show the badge.
4. An organiser sees "1 avatar photo waiting", opens it, rejects it with a reason; the entrant sees
   the reason.
5. The entrant saves again; the organiser approves; the entrant page, the header and the
   leaderboard show the photo after a reload.
6. The organiser removes it with a reason; the badge returns and the entrant sees the notice.
7. The keyboard-only pass: every editor control is reachable, labelled and visibly focused; axe
   reports no violations; the page works at 320 px wide (SC-007).

## 3. Local rehearsal with the real site

```text
npm run dev
```

Sign in as a local test entrant, upload a photo from a phone on the same network (or the browser's
device mode), and check: a sideways phone photo opens the right way up; framing and saving takes
under a minute (SC-002); the organiser review takes under 30 seconds (SC-008).

## 4. Before release

- radio-kit v0.5.0 is tagged and the pin updated (owner approval for the tag).
- `docs/FREE_TIER_BUDGET.md` has the avatars line (research R14).
- The migration's PR carries a `## Rollback` section.
