# Implementation Plan: Entrant Avatars

**Branch**: `027-entrant-avatars` | **Date**: 2026-12-12 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/027-entrant-avatars/spec.md`

## Summary

Every entrant gets an avatar: a callsign badge by default, or a photo they upload, frame and
preview in the browser, which shows only after an organiser approves it.

The design in brief:

- **Badge, drawn by the page:** the last three characters of the base callsign in a circle, in one
  of eight theme colours chosen from the callsign, with no file and no request (R10).
- **Editor in the browser, no new dependency:** a canvas editor (move, zoom, quarter turns, reset;
  mouse, touch and keyboard) that opens phone photos the right way up and makes two renditions,
  256 × 256 (≤ 48,000 bytes) and 64 × 64 (≤ 8,000 bytes), in WebP or JPEG. Re-drawing keeps only
  the pixels, so hidden details are gone before upload (R2, R4).
- **The server trusts nothing:** a new radio-kit module, `@sdarc/radio-kit/image`, walks the whole
  PNG, JPEG or WebP container and refuses metadata, text, animation, extra payloads and any other
  format; the Worker also requires the exact dimensions and byte limits, on the way in and on the
  way out (R3). Bodies are bounded, writes are same-origin, signed in and rate-limited (10 saves a
  day) (R5, R9).
- **Stored in D1:** a new `avatars` table holds at most one waiting and one approved photo per
  entrant, plus `avatar_notices` for rejections and removals (migration `0015_avatars.sql`, R1).
- **Approval:** organisers approve or reject waiting photos, and remove approved ones, on the
  organiser page and with `npm run admin -- avatars …`; decisions are by photo id and guarded
  against races; everything is audited without the picture (R8, R11, R13).
- **Served safely and cheaply:** approved photos at `/api/v1/avatars/:callsign?v=&size=` with strict
  headers and a year's cache per version; waiting photos only to their entrant and organisers,
  never cached. Lists carry each entrant's avatar version from one join, and changes reuse the
  existing per-contest cache bump (R6, R7, R14).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12; browsers: the site's supported set
(current Chrome, Edge, Firefox, Safari on desktop, iOS and Android).

**Primary Dependencies**: no new packages.
- **radio-kit** v0.5.0 (new `image` module; owner approval needed to tag), plus existing `http`
  (`readJson`, `assertSameOrigin`, `API_SECURITY_HEADERS`), `auth` (`consumeLimit`), `branding`
  (`parseLogoDataUri`-style data URI parsing) and `ham` (`baseCallsign`).
- **Web platform**: `createImageBitmap` with `imageOrientation`, canvas 2D, `toBlob`, pointer events.

**Storage**: D1, migration `0015_avatars.sql`: tables `avatars` and `avatar_notices`; new audit
actions and a rate limit. See [data-model.md](data-model.md).

**Testing**: Vitest (radio-kit `image` unit tests with hand-built and fixture files; Worker
integration tests in the Workers runtime with D1; web component tests with jsdom, the canvas maths
tested as pure functions), Playwright end-to-end with axe (desktop and phone), and the existing
contrast tests for the badge tokens.

**Target Platform**: Cloudflare Worker + D1 (Free plan); the React web app.

**Project Type**: web application (Worker API + React SPA) in the existing monorepo, plus the shared
radio-kit package.

**Performance Goals**: saving a photo answers in well under a second; the save handler's CPU
(base64 decode and container walk of ≤ 56 KB) stays under 2 ms; a leaderboard needs no extra D1
query for avatars.

**Constraints**: 10 ms CPU and 50 queries per request; 100,000 rows written a day (a save writes
3–4 rows); 500 MB database (≤ 56 KB per stored photo); page CSP unchanged (`img-src 'self'
data:`, `style-src 'self'`); no request to any outside service.

**Scale/Scope**: a club's entrants (tens to a few hundred); leaderboards up to ~200 rows.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | One Worker + D1 only; pictures in D1 (R1); resizing and encoding in the browser (R2, R4); the server's work is a bounded container walk (R3); requests and rows budgeted (R14). | Pass |
| II. Portable deployments | No club values or URLs; nothing to configure; migration is additive and idempotent in tooling. | Pass |
| III. Contests are data | Untouched: no scoring or rules change; avatars are shown beside results, not part of them. | Pass |
| IV. Server-authoritative scoring | Untouched. | Pass |
| V. Published results frozen | Published revisions aren't changed; the avatar version is joined when a results response is built (contracts/http.md). Certificates unchanged (FR-024). | Pass |
| VI. Shared foundations | Generic image checking goes into radio-kit as `image` (v0.5.0), not a local copy; product logic (approval, badge) stays here. | Pass (needs a kit release, approved by the owner at the time) |
| VII. Security and privacy | Same-origin, session, bounded body and rate limit on writes; parameterised SQL; strict response headers; metadata refused by structure (R3) and removed by re-drawing (R4); waiting photos private and uncached; photos deleted (not hidden) on replace, reject, remove and account deletion; export includes them; no picture in logs or audit. | Pass |
| VIII. Test-first, proven | Failing tests first for `inspectRaster`, the endpoints, the races and the editor maths; end-to-end with axe. | Pass |
| IX. Accessible, on-brand | Badge colours are tokens with AA contrast tests in both themes; the editor is keyboard and touch operable with labelled controls and visible focus; avatars never replace the callsign text. | Pass |
| Engineering constraints | No new dependency; `/api/v1/` routes with stable codes; one numbered forward-only migration with a rollback note; audited actions. | Pass |

**Post-design re-check (after Phase 1)**: unchanged, all pass. The one external step is the
radio-kit v0.5.0 tag, which needs the owner's go-ahead like every release.

## Project Structure

### Documentation (this feature)

```text
specs/027-entrant-avatars/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R14
├── data-model.md        # Phase 1: tables, states, audit, changed paths
├── quickstart.md        # Phase 1: how to check it
├── contracts/
│   ├── http.md          # API routes and changed responses
│   └── cli.md           # npm run admin -- avatars …
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
../radio-kit/src/image/                 # new kit module (v0.5.0)
├── inspect.ts                          # inspectRaster: PNG, JPEG, WebP container walk
├── inspect.test.ts
└── index.ts

migrations/0015_avatars.sql             # avatars, avatar_notices

apps/worker/src/
├── avatars/
│   ├── store.ts                        # save, withdraw, remove, approve, reject (batches, guards)
│   ├── check.ts                        # data URIs → inspectRaster → dimensions and byte limits
│   └── serve.ts                        # the picture response (headers, re-check)
├── http/routes/avatars.ts              # /me/avatar*, /avatars/:callsign, /organiser/avatars*
├── identity.ts                         # LIMITS.avatar
├── refdata/audit.ts                    # new actions
├── entrants/deletion.ts, export.ts, account.ts   # delete, export, /me
├── organisers/attention.ts             # avatarsWaiting
└── public/boards.ts, entrant.ts, results.ts      # avatar version per entrant

apps/worker/test/avatars/               # integration tests

apps/web/src/
├── avatar/
│   ├── Avatar.tsx                      # photo or badge, falls back to the badge on error
│   ├── badge.ts                        # characters and colour class
│   ├── AvatarEditor.tsx                # canvas editor and previews
│   ├── frame.ts                        # pure maths: cover, clamp, zoom, rotate
│   ├── encode.ts                       # renditions, WebP→JPEG fallback, quality steps
│   └── *.test.ts(x)
├── pages/Account.tsx                   # "Your photo" section
├── pages/Entrant.tsx, Leaderboard.tsx, Results.tsx   # avatars beside callsigns
├── frame/                              # header: own avatar
├── organiser/                          # "Avatars waiting" and "Remove a photo"
├── theme.css, styles.css, contrast.test.ts

scripts/entrants/commands.ts            # avatars pending|approve|reject|remove
scripts/admin/help.ts                   # the avatars group

tests/e2e/avatars.spec.ts
tests/fixtures/avatars/                 # synthetic pictures (no real people)
docs/FREE_TIER_BUDGET.md, docs/TRACEABILITY.md, docs/decisions/0028-entrant-avatars.md
```

**Structure Decision**: the existing monorepo layout. Worker logic goes in a new
`apps/worker/src/avatars/` service used by both the routes and the `entrants` command runner, the
way aliases are shared (024). The editor and badge live in `apps/web/src/avatar/`. The container
check goes in radio-kit because both sites could use it (Principle VI).

## Complexity Tracking

No constitution violations to justify.
