# Implementation Plan: Year on the Air ("Wrapped")

**Branch**: `029-year-wrapped` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/029-year-wrapped/spec.md`

## Summary

Each December the organiser publishes a Year on the Air: every member gets a public, animated,
swipeable story of their year in the club's schemes at `/wrapped/<year>/<callsign>`, ending in a
summary card they can share as a picture or a link; the club gets a club card. Members can make
theirs private or opt out.

The design in brief:

- **Worked out offline:** a pure engine module (`packages/rules-engine/src/wrapped/`) turns a
  member's contacts, their earlier contacts and the club's summaries into the card figures. An
  organiser's local-Node command reads D1, previews, and publishes one small JSON row per member and
  one for the club, as fun awards do (R1–R4, R7, R8).
- **Which contacts:** stored contacts in the period that lie in some scheme and weren't excluded or
  disallowed there, for active members, whoever uploaded them (R2).
- **Stored small:** migration 0017 adds `wrapped_years`, `wrapped_members`, `wrapped_club` and
  `players.wrapped_choice` (public, private, none) (R6, R13).
- **Read cheaply:** the member page is one request of at most 2 statements and no scoring (FR-008,
  R14, R15).
- **Shown as a story:** a lazy route chunk with a story player and 15 SVG/CSS cards, each with its
  own gradient (theme tokens) and animation, fully keyboard and screen-reader usable, still under
  reduced motion (R9, R10).
- **Shared:** a 1080 × 1920 PNG drawn with Canvas 2D in the browser and offered through the share
  sheet (R12); link previews from Open Graph tags the Worker adds to `index.html` for `/wrapped/*`,
  with one picture per edition made at publish in local Node via Playwright's Chromium (R11).
- **Mode groups:** a small `modeGroup` added to radio-kit (v0.7.0, owner's approval) (R5).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12; the site's supported browsers.

**Primary Dependencies**:
- **radio-kit v0.7.0**: `ham.modeGroup` (new); existing `dxcc.lookup`, `ham.locatorCentre`,
  `ham.distanceKm`, `flags`.
- **Worked All**: no new packages. Playwright (already a dev dependency for e2e) renders the
  link-preview picture in the admin command (R11).

**Storage**: D1 migration `0017_year_wrapped.sql` (three tables, one column). See
[data-model.md](data-model.md).

**Testing**:
- Vitest `rules-engine`: golden logs per card, determinism, personalities and lines at thresholds.
- Vitest `worker` (workerd + D1): the endpoints, statement counts, Open Graph HTML, the choice.
- Vitest `admin-node`: preview, publish, republish, off, picture fallback, audit rows.
- Vitest `web` (jsdom): the player, each card, the account choice, the banner, the share flow (with a
  stubbed canvas and `navigator.share`).
- Playwright e2e with axe on desktop and phone (320 px), light and dark, reduced motion; a rehearsal
  step.

**Target Platform**: Cloudflare Worker + D1 + static assets (Free plan); the React web app.

**Project Type**: web application (Worker API + React SPA) in the existing monorepo, plus radio-kit.

**Performance Goals**: first card in under 2 s on a mid-range phone from one API request (SC-002);
share picture in under 3 s (SC-005); smooth card animations (transform and opacity only).

**Constraints**:
- 10 ms CPU and 50 queries per request; the member page uses ≤ 2 statements;
- main web chunk ≤ 150 KB (149.7 KB today): everything new is in a lazy chunk except a few lines
  for the home banner and the account section;
- page CSP unchanged (`img-src 'self' data:`, `connect-src 'self'`); no request to another site;
- publish for 100 members writes < 200 rows (SC-003).

**Scale/Scope**: tens to a few hundred members; up to ~100,000 contacts for one member; 2026's
edition ≈ 40,600 contacts (the Scrabble re-run).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | Heavy work in local Node only (FR-002); the page is one ≤ 2-statement request; Open Graph adds one Worker request and one statement per `/wrapped/*` page view; no new Cloudflare product (R11, R14). | Pass |
| II. Portable deployments | Nothing club-specific in code: the club name, logo and period come from installation data and the command. `run_worker_first` changes go in `wrangler.jsonc.example` and setup. | Pass |
| III. Contests are data | No contest-specific code; the figures read stored contacts and finalised results generically. Not a scoring change. | Pass |
| IV. Server-authoritative, deterministic | Figures are computed by a pure, deterministic engine module from stored data, with documented tie-breaks; the browser only displays them. | Pass |
| V. Published results frozen | Reads finalised results; changes none. Editions are their own records, replaced only by an audited republish. | Pass |
| VI. Shared foundations | `modeGroup` goes in radio-kit (v0.7.0, owner's approval); geo and DXCC from radio-kit. | Pass (kit release needs the owner's approval) |
| VII. Security and privacy | Public by owner decision, with Private and opt-out (FR-015, FR-015b); the same page for every "nothing" case; no new personal data (callsigns already public); bounded inputs; CSRF on the choice; audit on every write. | Pass |
| VIII. Test-first, proven | Failing golden tests per card before code; Worker, admin and web tests; e2e with axe. | Pass |
| IX. Accessible, on-brand | Colours as tokens with contrast tests over each gradient; keyboard and screen reader; no auto-advance; reduced motion; text versions of charts; works at 320 px. The cards are deliberately more colourful than the site's blue and white, as the spec asks, but still tokens. | Pass |
| Engineering constraints | No new runtime dependency; one forward-only migration with a rollback note; additive `/api/v1/` fields and endpoints; ADR-0030 records the design. | Pass |

**Post-design re-check (after Phase 1)**: all pass. Steps that need the owner at the time: tagging
radio-kit v0.7.0, and publishing an edition on the live site.

## Project Structure

### Documentation (this feature)

```text
specs/029-year-wrapped/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R15
├── data-model.md        # Phase 1: migration, figures, rules, audit actions
├── quickstart.md        # Phase 1: how to check it
├── contracts/
│   ├── http.md          # endpoints, Open Graph HTML
│   ├── cli.md           # wrapped preview / publish / preview-picture / off
│   └── ui.md            # routes, player, cards, banner, account
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
../radio-kit/src/ham/mode-group.ts (+ test, export)     # modeGroup, v0.7.0

migrations/0017_year_wrapped.sql

packages/rules-engine/src/wrapped/
├── figures.ts           # MemberYear from contacts (+ earlier contacts, club context)
├── club.ts              # ClubYear and comparisons (percentile, rarest)
├── personality.ts       # fixed rules
├── lines.ts             # playful lines
└── types.ts
packages/rules-engine/test/wrapped/                        # golden logs per card

apps/worker/src/wrapped/
├── read.ts              # contacts that count (R2), paged (R3) — used by the command
├── publish.ts           # statements for publish / off
├── view.ts              # GET member / club; Open Graph lookup
└── og.ts                # HTMLRewriter injection
apps/worker/src/http/routes/wrapped.ts, me.ts (choice), public.ts (home)
apps/worker/test/wrapped/

scripts/wrapped/commands.ts, picture.ts (Playwright render), scripts/admin/help.ts
scripts/wrapped/*.test.ts

apps/web/src/wrapped/                                      # lazy chunk
├── Story.tsx            # the player
├── cards/*.tsx          # one per card
├── share.ts             # Canvas 2D picture
├── count-up.ts, confetti.tsx, world.tsx (reuses pages/world-map.ts)
└── wrapped.css
apps/web/src/pages/Home.tsx (banner), Account.tsx (choice), App routes
apps/web/src/theme.css, contrast.test.ts                   # --wa-wrap-* tokens

wrangler.jsonc.example, setup (run_worker_first /wrapped/*)
tests/e2e/wrapped.spec.ts, tests/rehearsal/season.spec.ts (publish step)
docs/decisions/0030-year-on-the-air.md, docs/FREE_TIER_BUDGET.md, docs/TRACEABILITY.md,
README.md, Help page
```

**Structure Decision**: the existing monorepo layout. Figures in the pure engine package for
determinism and golden tests; reading and writing in the Worker package (imported by the local-Node
command, as for fun awards); display in a lazy web chunk; one generic helper in radio-kit.

## Complexity Tracking

No constitution violations to justify.
