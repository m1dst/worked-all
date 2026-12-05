# Implementation Plan: Club look and feel

**Branch**: `021-club-look-and-feel` (on Worked All's `main` working copy, as for 016–020) | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/021-club-look-and-feel/spec.md`

## Summary

Restyle the whole site in new.sdarc.net's style, add War Machines-style club branding, adopt War
Machines' footer and link results callsigns to QRZ.com.

- **Look:** new tokens in `theme.css` (club blue, red, navy, neutrals; a matching dark palette) and
  a rewritten `styles.css`. Roboto and Inter are bundled from npm font packages and served by the
  site. The header, mobile menu, page banner, cards, tables, winner marks and footer are rebuilt as
  small React components in `apps/web/src/frame/`.
- **Branding:** the logo and URL checks move into radio-kit as a new `branding` module (one copy
  for both sites, constitution VI), released as kit 0.2.0. Worked All stores four new settings
  (logo, club URL, invitation contact, source URL), serves the logo at `/api/v1/club/logo`, adds
  them to `/config`, and gets organiser commands and setup options.
- **QRZ.com:** a `QrzLink` component uses the kit's `baseCallsign`; it is placed in every results
  view.
- **Footer:** a version line from `/version`, which gains `builtAt`.

No scoring, data or route changes. No new outside requests.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12

**Primary Dependencies**:
- the web app: React 19, Vite 8, radio-kit's `web` and `ham` modules;
- new: `@fontsource-variable/inter` and `@fontsource-variable/roboto`, latin subset only, bundled
  by Vite into hashed `/assets` files;
- the worker: radio-kit `http`, plus the new radio-kit `branding` module.

**Storage**: D1 `settings` table (key/value JSON, existing). New keys: `club.logo` (a data URI),
`club.url`, `club.invite` and `site.sourceUrl`. No migration needed.

**Testing**:
- Vitest projects `web` (components, contrast), `worker` (config, logo route) and `admin-node`
  (commands).
- Kit: `pure` (branding checks).
- Playwright e2e plus the 019 accessibility checklist (`tests/acceptance/a11y-checklist.spec.ts`).
  The site has no screenshot baselines.

**Target Platform**: Cloudflare Workers (static assets plus the API); browsers from 320 px

**Project Type**: web app (worker + SPA), plus a radio-kit library module

**Performance Goals**:
- The logo costs one cached request: immutable when versioned, otherwise 5 minutes.
- Fonts are 2 woff2 files, immutable under `/assets`.
- `/config` stays one settings read: the logo blob is left out of the read, as War Machines does.

**Constraints**:
- CSP unchanged: `img-src 'self' data:`, `font-src 'self'`.
- Every colour is a token.
- WCAG 2.2 AA in both themes; reduced motion respected.
- No hand-edited baselines.

**Scale/Scope**:
- About 20 pages restyled; 1 new API route; 4 settings; about 6 organiser commands; 2 setup options.
- 1 kit module, released as 0.2.0.

## Constitution Check

| Principle | How this plan meets it | Gate |
|---|---|---|
| I. Free-tier first | One extra cached request (the logo); fonts are static assets; `/config` still makes one D1 read. | ✓ |
| II. Portable, club-owned | Each installation sets its own logo, URL, invitation contact and source URL. SDARC values live only in its database, not in code. | ✓ |
| III. Contests are data | No contest or rules change. | ✓ |
| IV. Deterministic scoring | Scoring is untouched. | ✓ |
| V. Frozen rules | Untouched. | ✓ |
| VI. One copy | Logo sniffing and club-URL checks go into radio-kit `branding` (0.2.0) instead of a second copy. War Machines adopting it is a later, separate change. QRZ uses the kit's `baseCallsign`. | ✓ |
| VII. Security & privacy | No SVG (it can carry script); type sniffed from bytes; 60,000-byte cap; URL checks with no credentials. QRZ links carry `noopener noreferrer`, and the site makes no calls to QRZ. CSP is unchanged. The new settings are audited. | ✓ |
| VIII. Test-first | Branding checks, `QrzLink`, the logo route, `/config` and the commands each get tests first. | ✓ |
| IX. Accessible, on-brand | The blue and white identity continues, with red only on Register (R2). Fonts are bundled with their licences. Contrast is tested for every pair in both themes; the 019 checklist is rerun. | ✓ |

Post-design re-check: unchanged, all ✓.

## Project Structure

### Documentation (this feature)

```text
specs/021-club-look-and-feel/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── api.md          # /config additions, /club/logo, /version builtAt
│   ├── commands.md     # organiser commands and setup options
│   ├── kit-branding.md # radio-kit branding module
│   └── ui.md           # tokens, components, page banner, QRZ link, footer
└── checklists/requirements.md
```

### Source code

```text
../radio-kit/src/branding/          # new: logo.ts (sniff, data URI, limits), url.ts, index.ts, tests
../radio-kit/package.json           # export "./branding"; version 0.2.0; CHANGELOG

apps/worker/src/settings.ts         # new keys; logo blob excluded from the read; clubLogoVersion
apps/worker/src/http/routes/config.ts   # clubUrl, clubLogoUrl, clubInvite, sourceUrl
apps/worker/src/http/routes/club.ts     # new: GET /club/logo
apps/worker/src/http/routes/health.ts   # /version adds builtAt (from BUILD_ID)
apps/worker/test/…                  # config, logo route, version tests

scripts/entrants/commands.ts        # settings club-url | logo set|clear|show | invite | source-url
scripts/admin/help.ts               # help lines
scripts/ops/setup-steps.ts          # --club-logo <file>, --club-url <url>

apps/web/src/theme.css              # new palette (light + dark)
apps/web/src/styles.css             # rewritten
apps/web/src/fonts.ts               # imports the two font packages (latin)
apps/web/src/frame/Layout.tsx       # header, menu, footer
apps/web/src/frame/Header.tsx, MobileMenu.tsx, Footer.tsx, PageBanner.tsx, QrzLink.tsx, Winner.tsx
apps/web/src/pages/*.tsx            # banners, QRZ links, table classes
apps/web/src/contrast.test.ts       # new pairs
apps/web/public/licences/           # Roboto (Apache-2.0), Inter (OFL-1.1) texts
docs/OPERATIONS.md, docs/INSTALL.md # branding commands; THIRD_PARTY notes
```

## Order

1. **Kit `branding` module** (tests first) → local kit commit → owner go-ahead to tag and push
   0.2.0 → Worked All switches its pin (the `switch-kit` flow). Until then, Worked All develops
   against the local kit; nothing is pushed while it points there.
2. **Worker**: the settings keys, `/config`, `/club/logo`, `/version` builtAt.
3. **Commands and setup options**, with tests.
4. **Tokens and fonts**: `theme.css`, the contrast pairs, and the fonts.
5. **Frame**: header, mobile menu, footer, page banner.
6. **Pages**: banners, cards, tables, winner marks, QRZ links.
7. **Checks**: unit tests, e2e, the 019 checklist at every width in both themes, the full local CI.
8. **Show the owner** a local preview (light and dark, phone and desktop) before committing (SC-001).
9. **Deploy** on the owner's go-ahead. Then set SDARC's values (owner, 2026-12-05):
   - the logo `website/astro/public/img/logo.png`, the same file as War Machines;
   - `club.url` https://www.sdarc.net;
   - `club.invite`, the owner's email as on War Machines (typed at the command, never committed);
   - `site.sourceUrl` https://github.com/m1dst/worked-all.

The owner approved tagging and pushing kit v0.2.0 once its tests pass (2026-12-05).

## Risks

- **The kit release.** Approved by the owner. If the kit's release checks fail, the release
  waits and Worked All isn't pushed until the checks pass.
- **Contrast** (worked out 2026-12-05):
  - #1474c4 is 4.86:1 on white and 4.65:1 on the #fafafa page.
  - White on red #d7372a is 4.70:1.
  - Dark-mode link #6aaef0 is 7.40:1 on its surface.
  - Footer muted text is 7.11:1.

  All pass AA for text, but the blue on #fafafa has little margin, so small text on the page
  background uses the surface colour or the darker brand. The contrast test settles each pair.
- **Accessibility regressions** from the new header and menu: the 019 checklist and keyboard specs
  cover focus order, Escape and `aria-expanded`.
- **Font size on the first visit**: about 110 KB for two variable fonts, cached a year.
  `font-display: swap` avoids invisible text.
