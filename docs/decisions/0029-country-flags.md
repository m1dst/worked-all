# ADR-0029: Country flags: small PNGs from radio-kit, a table by primary prefix, the entrant's country stored with the entry

**Status:** Accepted · **Date:** 2026-12-12 · **Spec:** 028 · **Research:** 028 R1–R13

## Context

The owner wants small flags beside country (DXCC entity) names and beside entrants' callsigns:
the entrant grid, "What you need next", the rules page, My contacts, the upload preview,
leaderboards, results, entrant pages and the Hall of Fame. Certificates and the progress map stay
as they are (owner, 2026-12-12).

The site's principles shape the choice:
- no request to another site when a page loads;
- bundled third-party material under a compatible licence;
- nothing read twice by a screen reader;
- generic radio code in radio-kit (Principle VI);
- the Free plan's 10 ms of CPU and query limits per request.

Emoji flags don't show on Windows. About 350 DXCC entities, including the CQ/WAE-only ones, aren't
all nations with flags of their own. Leaderboards and results don't load the country file today.

## Decision

- **Pictures.** flag-icons (MIT) designs, rasterised once by a radio-kit script to 32 × 24 PNGs,
  shown at 16 × 12. They are committed in radio-kit's new `@sdarc/radio-kit/flags` module (median
  560 bytes, largest 2.1 KB). The SVGs as published weigh up to 182 KB.
- **Table.** `ENTITY_FLAGS` is keyed by the country file's primary prefix (so it covers WAE-only
  entities). Each entity shows:
  - its own flag where it has a widely recognised one;
  - otherwise its nation's flag, with the reason recorded;
  - the UN flag for the UN and ITU entities;
  - otherwise a placeholder (a white box with a grey cross).

  Northern Ireland shows the Union flag (owner, 2026-12-12). A radio-kit test pins completeness
  against a committed entity snapshot. Worked All's country-file import and `npm run doctor` report
  any entity a new country file adds.
- **Served as static files** at `/flags/<code>.png`, copied from radio-kit at build. Cloudflare
  serves them without running the Worker; they are cached for a week and loaded lazily.
- **Shown as decoration**: a 16 × 12 `<img alt="">` beside unchanged text. Pages receive only flag
  codes, so the table stays out of the browser's main bundle.
- **The entrant's country** is stored as `entries.home_entity` (migration 0016). The single score
  writer sets it from the contest's country file and the registered callsign; pages read it
  through the joins they already make. An unknown callsign stores nothing and shows no flag. An
  organiser command backfills older entries, as a dry run unless `--apply` is given.
- **Fresh after deploy**: cached public responses fold in a code constant, `PUBLIC_VIEWS_FORMAT`,
  so a change to a response's shape rebuilds them.

## Consequences

- Flags cost no Worker requests and no added reads on any page. Score writes gain one small
  `UPDATE`.
- A new entity in a future country file shows the placeholder until radio-kit's table is updated;
  the import and `doctor` say which.
- A flag design change reaches visitors within a week (the cache lifetime).
- War Machines can adopt the same module.

## Alternatives considered

- **Emoji:** not shown on Windows.
- **Raw SVGs:** too heavy for the flags with coats of arms.
- **A sprite sheet:** every page downloads all of it.
- **Looking up the callsign when a page is read:** extra reads when the cache is cold.
- **A country on the player rather than the entry:** not from each contest's own country file.
