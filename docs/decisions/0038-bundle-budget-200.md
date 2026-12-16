# ADR-0038: The main web chunk may be up to 200 KB gzipped

**Status:** Accepted · **Date:** 2026-12-16 · **Supersedes:** the 150 KB goal in the 004 plan

## Context

`npm run build` fails when the site's largest JavaScript chunk is over its budget
(`scripts/check-bundle.ts`), and CI's validate job runs it. The budget was set at 150 KB gzipped
in spec 004's plan (2026-12-02), "so the first page is quick on a phone". No measurement or
load-time target was recorded for the figure; 150 was a round number.

The main chunk has grown with the site:

| When | Main chunk (gzipped) |
| --- | --- |
| 006, public site | 85.9 KB |
| 027, avatars | 149.0 KB |
| 029, year on the air | 149.7 KB |
| 035, ADIF download, on radio-kit v0.11.0 | 150.1 KB |

Since 027 every feature has had to lazy-load something to fit, and radio-kit v0.10.0's
`modeGroupMembers` (work done at import, fixed in v0.11.1) tipped it over by itself. Measured from a
source-map build on 2026-12-16, the chunk is roughly React and React DOM 66 KB, the rules engine
44 KB, the web app's own code 37 KB and radio-kit 13 KB (each group gzipped separately, so they
overstate the 150 KB whole).

## Decision

- The budget is **200 KB gzipped** for the largest chunk. The owner chose the figure on 2026-12-16.
- The check, the build step and CI stay as they are; only the number changes.
- The real saving is taken separately: the rules engine moves out of the main chunk into the pages
  that need it (its own spec). The budget is not lowered back by this ADR; a later decision can.

## Consequences

- Features stop spending effort on lazy-loading just to save a few hundred bytes.
- Each extra 10 KB gzipped costs a phone on slow 4G roughly 50 ms to download, plus parse time. Up
  to 50 KB more is allowed, so the first page could get up to about a quarter of a second slower
  before the engine split takes weight out.
- The check still catches a large accidental import (a whole library or data file in the main
  chunk).

## Alternatives considered

- **Keep 150 KB.** Each feature keeps fighting for bytes, and the kit fix alone (0.5 KB) leaves no
  room for the next one.
- **160 KB.** Enough for the next few features, but no less arbitrary than 200 and soon reached.
- **A load-time budget measured on a throttled phone profile.** Closer to what users feel, but needs
  a browser in the build and is noisier than a byte count.
