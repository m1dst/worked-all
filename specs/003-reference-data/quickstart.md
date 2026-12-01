# Quickstart: validating Reference Data (003)

Prerequisites: `npm ci`; radio-kit checked out at `../radio-kit` with the dxcc diff/update (pulled
forward from 001) and the `ops` D1 binding helper; optionally `.cache/cty.dat` (real AD1C file, never committed)
and an older copy for update tests. Everything runs locally: Miniflare's D1 and workerd through
`@cloudflare/vitest-plugin`; no Cloudflare account needed.

## US1: country file stays current

```bash
npx vitest run --project refdata --project worker -t country
npm run refdata -- country import .cache/cty-older.dat      # local D1: first version
npm run refdata -- country import .cache/cty.dat            # newer: stored, diff summary printed
npm run refdata -- country diff 2026-10-28 2026-11-30
npm run refdata -- country why R9XAC --version 2026-10-28 --version 2026-11-30
```

**Expected**: the newer file is accepted with a change summary (e.g. R8X/R9X moving to European
Russia); a following open test contest gets a changelog entry and a rescore request; a pinned one
doesn't; a frozen one doesn't. The fault suite (unreachable, truncated, older, collapsed) keeps the
current version and records each refusal (SC-002).

## US2: members follow the spreadsheet

```bash
npx vitest run --project worker -t members
npm run refdata -- members sync            # against the test CSV served by the test harness
npm run refdata -- members why G0ABC --at 2027-06-01
```

**Expected**: only callsigns stored; `MOIEP` rejected and reported; `G4AJA/M0PBZ` stored as G4AJA;
overrides survive syncs; a sync removing over 20% is held until `members confirm`; membership is
dated (joined 20 June: not a member on 1 June unless the organiser records an earlier date).

## US3: invited clubs

```bash
npm run refdata -- list import invited --group ANDOVER fixtures/andover.txt --reason "List from Andover ARC"
npm run refdata -- list show invited
```

## US4: shipped lists and full-list presets (002 T081)

```bash
npm run contest -- validate contests/presets/*.json contests/lists/*.json
npx vitest run --project rules-engine packages/rules-engine/test/golden/presets.test.ts
```

**Expected**: 88 counties, 49 squares, 20 parishes, 121 postcode areas, each with source and
version; every historical preset scores its fixture with the full lists to hand-computed results.

## US5: reproducibility

```bash
npx vitest run --project worker -t reproducible
```

**Expected**: a contest scored, updated (country file and list), closed and rebuilt from its
recorded versions gives byte-identical results (SC-004).

## US6 and budget

```bash
npm run refdata -- status
npm run bench          # includes the scheduled-stage CPU gates (≤ 8 ms each in workerd)
```

**Expected**: every stage within budget; a simulated normal day writes ≤ 10,000 rows (SC-006);
`grep` over stored rows and captured logs finds no non-callsign sheet content (SC-007).
