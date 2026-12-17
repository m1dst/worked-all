# Implementation Plan: Home notice card

**Branch**: `037-home-notice-card` | **Date**: 2026-12-17 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/037-home-notice-card/spec.md`

## Summary

Organisers can put one notice on the home page pointing to a contest run on another site. The
first one is War Machines 2027.

- **Storage**: one setting, `home.notice`, in the existing `settings` table. It holds the title,
  text, address, optional link wording and optional last day. There is no migration (research R1).
- **Worker**: `parseNotice` and `noticeShowing` in `settings.ts`. `loadSettings` reads the notice,
  and `GET /config` sends it, or `null` once its last day has passed in UTC (R2, R3).
- **Organiser CLI**: `settings notice set|show|clear`, checked by the same `parseNotice` and
  audited in the same batch as the write (R4, R5).
- **Web**: a `NoticeCard` as the first card in the home page's Contests list. It has no Enter
  button, top five or entrant count, and it carries an "On another site" label and one link out.
  The empty-list line changes wording only while a notice shows (R6, R7).
- **Docs**: ADR 0040 records "a notice, not a contest" (R8), plus OPERATIONS.md and
  TRACEABILITY.md entries.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12, and the site's supported browsers.

**Primary Dependencies**: `@sdarc/radio-kit` as installed (`isValidClubUrl` from `./branding`,
`jsonResponse` from `./http`). No new packages and no kit change.

**Storage**: D1 `settings` row `home.notice` (data-model.md). No migration.

**Testing**:

- Worker (Workers pool):
  - `parseNotice`: each field's limits, trimming, the default link wording, real and impossible
    dates, an over-long or credentialed address, non-object values;
  - `noticeShowing` at the edges of the `until` day;
  - `/config` with no notice, a showing one, a lapsed one and an unusable one.
- CLI (`scripts/entrants/settings-notice.test.ts`, like `settings-branding.test.ts`): set, show,
  clear, refusals with exit codes, nothing stored on refusal, audit rows, the past-date warning.
- Web (`apps/web/src/pages/home-notice.test.tsx`): the card first, with no Enter button, top five
  or count; the link's `href`, `rel` and description; both empty-list wordings; no card while
  config loads; no card when `notice` is null.
- Playwright (`tests/e2e/public.spec.ts`): the notice set with the real command, the card on the
  home page, and axe, target size and overflow at 320 px in light and dark themes.
- `apps/worker/test/http-skeleton.test.ts` pins `/config`'s whole shape, so it gains
  `notice: null`, as it gained `music: null` in 033.

**Target Platform**: a Cloudflare Worker with D1 and static assets on the Free plan, plus the React SPA.

**Project Type**: a web application (Worker API, React SPA and organiser CLI) in the existing monorepo.

**Performance Goals**: no added request, query or cache (SC-005). `/config` grows by at most about
500 bytes while a notice is set. The main chunk grows by well under 1 KB. Measured 2026-12-17
(T019): the main chunk is 109.7 KB gzipped without the card and 109.8 KB with it; the largest chunk
is unchanged at 130.1 KB (`score-*`, lazy).

**Constraints**:

- 10 ms CPU and 50 queries per request (unchanged: the notice rides the existing settings read).
- The main bundle stays within its budget (`npm run build` checks it).
- CSP: no inline style. The card uses existing classes.
- Text is plain and rendered by React as text.

**Scale/Scope**: one notice per installation; one page (Home).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Free-tier first | No new product, request, query or cache; the notice is read by the settings query `/config` already runs. | Pass |
| II. Portable, club-owned | The notice is installation data set by the CLI. Nothing club-specific (War Machines, its URL) goes in code or committed config; test fixtures use example.org. | Pass |
| III. Contests are data | No contest row and no contest-specific code: the notice is outside the contest model (research R1). | Pass |
| IV. Server-authoritative scoring | Scoring untouched. | Pass |
| V. Frozen rules, reproducible results | Contests, results and the archive untouched (FR-009). | Pass |
| VI. Shared foundations | Reuses the kit's `isValidClubUrl`; notice logic is product code, so it stays here. | Pass |
| VII. Security and privacy | Input bounded and checked; SQL parameterised through the existing settings statements; text rendered as text; link `rel="noopener noreferrer"`; organiser-only writes, audited with a reason. | Pass |
| VIII. Test-first | Tests for parse, `/config`, CLI and UI are written before the code (tasks will order them first); e2e and axe cover acceptance. | Pass |
| IX. Accessible, on-brand | Heading level matches the cards, link described as leaving the site, state in text ("On another site"), existing tokens only, checked at 320 px in both themes. | Pass |

No violations. Re-checked after Phase 1 design: still no violations.

## Project Structure

### Documentation (this feature)

```text
specs/037-home-notice-card/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # GET /config's notice field
│   ├── commands.md      # settings notice set|show|clear
│   └── ui.md            # the card and the empty-list line
├── checklists/
│   └── requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
apps/worker/src/
├── settings.ts                     # HomeNotice, parseNotice, noticeProblem, noticeShowing; Settings.notice
└── http/routes/config.ts           # sends notice (or null)
apps/worker/test/
└── branding/notice.test.ts         # parse, showing, /config (beside branding.test.ts)

scripts/entrants/
├── commands.ts                     # settings notice set|show|clear; SETTINGS_USAGE
└── settings-notice.test.ts

apps/web/src/
├── lib/site.ts                     # SiteConfig.notice
├── pages/Home.tsx                  # NoticeCard first in ul.cards; empty-list wording
└── pages/home-notice.test.tsx

tests/e2e/public.spec.ts            # notice card + axe at 320 px

docs/decisions/0040-home-notice-not-a-contest.md
docs/OPERATIONS.md                  # the commands, next to the other settings
docs/TRACEABILITY.md                # 037 FR → tests
```

**Structure Decision**: the existing monorepo layout. Worker logic sits with the other settings in
`apps/worker/src/settings.ts`. The commands join the `settings` group in
`scripts/entrants/commands.ts`. The card lives in `Home.tsx`, as the contest cards do.

## Delivery

- Local commits on `037-home-notice-card`. Before pushing, run `npm run build`, `npm test`,
  `typecheck` and `lint` (the bundle check runs in the build).
- Push, the pull request and the merge each need the owner's go-ahead. Merging to `main` deploys.
- Setting the War Machines notice on the live site (`--env remote`) is a separate step, after
  deploy, with the owner's approval.

## Complexity Tracking

No constitution violations to justify.
