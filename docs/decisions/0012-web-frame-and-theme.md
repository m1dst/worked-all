# ADR-0012: One React single-page site, one token theme

**Status:** Accepted · **Date:** 2026-12-02 · **Spec:** 004 FR-036–FR-040, SC-011 · **Research:** R12, R13

## Context
Feature 004 delivers the first entrant pages (clarified: full styled pages now). Feature 006 adds
the public pages to the same site. Constitution I allows one Worker; IX requires one blue-and-white
token theme, WCAG 2.2 AA, keyboard operation and no third-party assets.

## Decision
- `apps/web`: React 19 + Vite, served from the Worker's static assets (SPA fallback; `/api/*` runs
  the Worker first). Runtime dependencies: `react`, `react-dom` only.
- Plumbing (router, API client, remembered key, key dialog) comes from radio-kit's `web` module,
  unstyled; Worked All styles it.
- `apps/web/src/theme.css` holds every colour as a token, light by default, dark by system
  preference or the visitor's choice (`wa:theme`). An automated contrast test checks every pair.
- Playwright + axe at desktop and 360 px phone widths, keyboard-only journeys, no horizontal
  overflow at 320 px, same-origin requests only.
- System fonts; no web fonts, analytics or third-party scripts (Turnstile only when configured).

## Consequences
- 006 extends the frame rather than starting a second app.
- Colour values may move to pass the contrast test; the master spec §9 table follows them.
