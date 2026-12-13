# Research: Country Flags

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-12

## R1. Where the flag pictures come from, and in what form

**Decision**: Take the flag designs from **flag-icons 7.8.0** (MIT licence, 278 flags in 4:3,
including the regional flags `gb-eng`, `gb-sct`, `gb-wls` and the placeholder `xx`). Rasterise each
once to a **32 × 24 PNG** (shown at 16 × 12 CSS pixels, so sharp on 2× screens) with a generator
script in radio-kit, and commit the PNGs to radio-kit. Neither flag-icons nor the rasteriser ships
in the site: both are radio-kit dev dependencies used only by the generator.

**Measured (all 278 flags, 32 × 24)**: PNG total 171,896 bytes, median 560, largest 2,112. WebP at
quality 0.9: total 232,424, median 812 (larger at this size). The SVGs as published: 2.17 MB total,
with Serbia 182 KB, Bolivia 102 KB, Mexico 85 KB and Spain 81 KB (coats of arms).

**Rationale**: a page with 50 different flags (a European country list) downloads about 30 KB, within
FR-020's 50 KB; a UK club's leaderboard shows four or five flags (about 3 KB). Small fixed-size PNGs
need no decoding work beyond an image and can't carry scripts.

**Alternatives considered**:
- *Emoji flags*: Windows shows two letters instead of a flag, and the regional flags (England,
  Scotland, Wales) are emoji tag sequences that few systems draw.
- *The SVGs as published*: too heavy for the flags with coats of arms; simplifying them by hand is
  unbounded work.
- *One sprite sheet*: one request, but every page downloads all 172 KB to show four flags.
- *Rasterising in a browser (Playwright canvas)*: output can change with browser versions; a
  stand-alone renderer gives the same bytes on every machine.

**Generator**: `@resvg/resvg-js` (MIT/MPL-2.0, prebuilt, no browser) as a radio-kit dev dependency.
Justification (constitution, minimal dependencies): dev-only, used only to regenerate committed
files, and it makes the output byte-for-byte repeatable, which the test that pins the files needs.

## R2. Which flag each entity shows

**Decision**: A hand-maintained table in radio-kit, keyed by the country file's **primary prefix**
(the entity's stable id in `@sdarc/radio-kit/dxcc`, e.g. `DL`, `GM`, `IT9`, `GM/s`), giving a flag
code and, when the flag is borrowed, a short reason. It covers every entity in the AD1C country
file, including the CQ/WAE-only entities (Sicily, Shetland, European Turkey, Bear Island, Vienna
Intl Centre) that WAE contests use and that have no ARRL DXCC number.

Rules applied when filling it in, recorded in the table's header:
1. An entity with its own widely recognised flag shows it (Scotland, Wales, Faroe Islands,
   Greenland, Gibraltar, Guernsey, Jersey, Isle of Man, Puerto Rico, Hong Kong).
2. A part of a nation without a widely used flag of its own shows the nation's flag (Azores and
   Madeira → Portugal; Corsica → France; Sicily → Italy; Shetland → Scotland, its WAE parent;
   Alaska and Hawaii → United States; Northern Ireland → the Union flag, by the owner's choice).
3. International bodies with an established flag use it (United Nations HQ and the Vienna and
   Geneva UN entities → the UN flag; ITU HQ → the UN flag, as a UN agency).
4. Anything else shows the placeholder: Antarctica, Spratly Islands, Scarborough Reef, the Sovereign
   Military Order of Malta (no flag-icons design), and deleted entities.

**Rationale**: the primary prefix is what the site already stores for every credit and grid row, so
no new id is needed. A table, not a rule, because the exceptions are the point.

**Alternatives considered**: keying by DXCC number (misses the WAE-only entities); deriving ISO
codes from entity names (fails on most exceptions).

## R3. The placeholder

**Decision**: our own drawing, radio-kit `src/flags/placeholder.svg`, served as `xx`: pale grey
(`#eef0f3`) with a darker grey (`#6b7280`) diagonal cross. It is visibly not a flag, and is the same
size as the rest.

**Changed during implementation (2026-12-12)**: the plan was flag-icons' own `xx` design, but at
32 × 24 its thin grey lines nearly vanished, so radio-kit draws its own.

**Note**: the placeholder is for an entity with no suitable flag. A callsign whose country can't be
worked out shows **no picture at all** (FR-017).

## R4. Keeping the mapping complete

**Decision**:
- radio-kit commits a snapshot of the entity list (primary prefix, name, DXCC number) taken from the
  current AD1C file by a script. A radio-kit test fails if any entity in the snapshot has no row,
  or a row names a flag with no picture, or a picture is unused.
- radio-kit exports `unmappedEntities(table)`. Worked All's country-file import report lists any
  unmapped entity in a newly imported file, and `npm run doctor` lists those in the file in force,
  so a new entity is noticed before a release of the table (FR-003). Unmapped entities show the
  placeholder meanwhile.

## R5. Getting the pictures onto the site

**Decision**:
- radio-kit exposes the PNG folder (`"./flags/png/*"` in its exports) and the flag-icons licence
  text.
- A small plugin in `apps/web/vite.config.ts` copies the PNGs into `dist/flags/` at build time
  (`writeBundle`) and serves them in development (a `configureServer` middleware). It also copies
  the licence to `dist/licences/flag-icons-MIT.txt`. No new package.
- `apps/web/public/_headers` gains `/flags/*  Cache-Control: public, max-age=604800`.

**Rationale**: static assets are served by Cloudflare without invoking the Worker (`run_worker_first`
covers only `/api/*`), so flag requests use none of the Free plan's 100,000 Worker requests a day.
A week's cache is enough because flags rarely change; a changed flag reaches visitors within a week.

**Alternatives considered**:
- *Importing each PNG through Vite* (hashed names, a year's cache): this needs a 278-entry map from
  code to file name in the page's JavaScript (about 14 KB). The main bundle has 1 KB left (149.0 of
  150 KB).
- *Data URIs inlined in API responses*: repeats the bytes in every response and defeats caching.

## R6. Showing a flag

**Decision**: one tiny component, `Flag({ code })`, which renders
`<img src="/flags/{code}.png" alt="" width="16" height="12" class="flag" loading="lazy" decoding="async">`.
- `alt=""` makes it decorative, so screen readers skip it and read the name or callsign once
  (FR-007).
- The fixed size means nothing moves while it loads (FR-010).
- The `.flag` style adds a 1 px edge in a new token, `--wa-flag-edge`, so white flags show on white
  (FR-009). It sits on the text's middle and stays beside the first line when a name wraps.

The component takes only a code from the API, so the flag table never reaches the browser's main
bundle. A broken picture leaves an empty 16 × 12 space and the text unchanged.

## R7. An entrant's flag (callsign → country) without extra reads

**Decision**: store each entry's **home entity**, the primary prefix the contest's country file
gives the entrant's registered callsign, in a new nullable column, `entries.home_entity`, added by
migration `0016_entry_home_entity.sql`.
- **Writing it**: `writeScoresStmts` is the only writer of scores (uploads, jobs, rebuilds,
  corrections and re-runs all go through it). It looks the callsign up with `lookup` on the
  compiled contest's country table it already holds, and adds one `UPDATE entries` statement to the
  batch it already sends. No new reads.
- **Reading it**: leaderboards, the entrant page and Hall of Fame site winners already join
  `entries`; results rows and award winners add a join on `(contest_id, player_id)` to the query
  they already run. The Worker turns the prefix into a flag code in memory (radio-kit table).
- **No result**: a maritime or aeronautical mobile, or an unknown callsign, stores NULL, so no flag
  shows (FR-017).

**Backfill**: entries scored before this release have NULL until their next score write. A new
organiser command, `npm run admin -- entrants home-countries <contest>|--all [--apply] --reason "…"`,
fills them in. It runs in local Node over D1 (as `rebuild` does) and is a dry run without
`--apply`. It updates only entries whose value is missing or different, and bumps each changed
contest's public version so cached pages refresh. Running it on the live site is a live write that
needs the owner's approval at the time.

**Why the prefix, not the flag code**: a correction to the flag table then applies at once,
without a backfill.

**Alternatives considered**:
- *Looking the callsign up when a page is read*: leaderboards and results don't load the country
  file today. Loading it costs several reads when the cache is cold (contest, versions in force,
  country file parts), which FR-019 rules out.
- *A column on players*: one value for all contests, not from each contest's own country file as
  FR-016 asks. It would also need its own write path at registration and on callsign changes.

## R8. Flags in country lists

**Decision**: the Worker adds an optional `flag` (code) to each item it already returns, only when
the contest's entity is a DXCC country (`entityIsCountry && entityOf === 'country'`):
- **progress grid**: `grid.entities[].flag`;
- **"What you need next"**: `items[].flag`; `nextFor` already has the entity id;
- **map**: no flags (FR-018, owner's choice). The map points are unchanged.

For other entity kinds the field is absent, so no flag shows (FR-008).

**Rules page list (FR-014)**: the rules response gains `countries?: { id, name, flag }[]` when the
entity is a country and the valid set is listable (at most 500, the existing limit), sorted by name.
The page shows it under the rules as "Countries that count (N)", inside a `<details>` element
closed by default when N is more than 20. The rules route already compiles the contest (it needs
the country file), so this adds no reads.

## R9. My contacts and the upload preview

**Decision**:
- **My contacts**: `myContacts` already compiles the contest. In country contests each row gains
  `country: { name, flag } | null`, from `lookup` of the worked callsign on the contest's country
  table. The response gains `countryColumn: true`, and the page adds a Country column after
  Callsign, showing "Not recognised" for null. 100 rows a page, so about 100 in-memory lookups:
  microseconds.
- **Upload preview**: the preview runs in its own lazily loaded worker chunk, which already has the
  compiled country table. The one per-contact table it shows is the custom-values table (contacts
  still needing a value); its rows gain `country`, computed there. The flag table is imported into
  that chunk only (about 6 KB), never the main bundle. The "examples" labels stay as they are.

## R10. Budgets

- **Database**: no new statement on any public page. Score writes gain one small `UPDATE` in a
  batch they already send. `rerun/run.ts` counts statements per step, and the count goes up by one
  for each entrant.
- **CPU**: the flag table is an in-memory map (about 350 entries). `lookup` per row in My contacts
  and per entrant on a score write costs microseconds, and is measured in the existing bench.
- **Worker bundle**: about 8 KB more (the table).
- **Web main bundle**: the `Flag` component and its CSS, a few hundred bytes. The budget has 1 KB of
  room (149.0 of 150 KB), so the build check decides. If it fails, move a rarely visited page
  (the playground's editor or the organiser page) into a lazy chunk rather than raise the budget.
- **Downloads**: flags only as shown, lazy-loaded, cached for a week (FR-020, FR-021).

## R11. Certificates

**Decision**: certificate components don't use `Flag`, and a test checks that the certificate page
and print view render no `.flag` element (FR-011).

## R12. Licences

**Decision**: flag-icons is MIT. Its licence text ships at `/licences/flag-icons-MIT.txt`, beside
the font licences that 021 put there (`inter-OFL.txt`, `roboto-OFL.txt`), and the README gains a short note on
bundled third-party material (fonts and flags) and their licences. The AD1C country file's entity
names in radio-kit's snapshot are facts used for testing, attributed in the snapshot's header as
the country file already is.

## R13. Cached public responses after the deploy

**Finding**: public responses are cached in D1 (`public_cache`) and in each isolate's memory, keyed
by a **data** version (scores, rules, revisions). A deploy that adds fields to a response doesn't
change that version. So until the data next changes, or the 30-day prune runs, leaderboards,
results, entrant pages and rules would keep serving the old JSON without flags.

**Decision**: `cachedJson` folds a code constant, `PUBLIC_VIEWS_FORMAT`, into the version it
compares. Each feature that changes a public response's shape bumps it; this feature sets it for the
first time. After the deploy every cached response is rebuilt once, on its next request. That costs
the normal cost of each page once, well within the read budget. A test checks that a stored row with
the old format is not served.

**Alternatives considered**: deleting `public_cache` in the migration (doesn't clear the isolates'
memory, and ties a cache rule to the schema); waiting for data changes (quiet contests would never
show flags).
