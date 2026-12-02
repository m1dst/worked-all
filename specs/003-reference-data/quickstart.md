# Quickstart: validating Reference Data (003)

Prerequisites: `npm ci`; radio-kit checked out at `../radio-kit` (with the dxcc diff/update and the
`ops` D1 binding helper); optionally `.cache/cty.dat` (the real AD1C file, never committed) for the
CPU benchmarks. Everything runs locally: Miniflare's D1 and workerd through
`@cloudflare/vitest-plugin`, and the CLI's local database through wrangler. No Cloudflare account
is needed. **Windows:** run the Vitest commands from a path with an upper-case drive letter
(`L:\...`); with `l:\...` the Vitest pools can't find their runner.

A fresh local database for the CLI scenarios:

```bash
rm -rf apps/worker/.wrangler/state
npx wrangler d1 migrations apply DB --local --config apps/worker/wrangler.test.jsonc
export WA_ORGANISER="Quickstart"
```

## US1: country file stays current

```bash
npx vitest run --project refdata --project worker -t country
npm run refdata -- country import packages/refdata/test/fixtures/cty-older.dat   # first version, 2026-11-30
npm run refdata -- country import packages/refdata/test/fixtures/cty-newer.dat   # 2027-01-15: change summary printed
npm run refdata -- country diff 2026-11-30 2027-01-15
npm run refdata -- country why R9XAC --version 2026-11-30 --version 2027-01-15
npm run refdata -- country import packages/refdata/test/fixtures/cty-older.dat   # refused: not newer (exit 1)
```

**Expected**: the newer file is accepted with a change summary (Kosovo added, Sicily removed, R9X
now European Russia); R9XAC is Asiatic Russia in 2026-11-30 and European Russia in 2027-01-15;
the older file is refused and the version in force stays. The tests show a following open contest
gets a changelog entry and a rescore request; pinned, frozen and draft contests don't; every fault
(unreachable, HTTP error, truncated, unparsable, older, same, collapsed, too large) keeps the
current version and records the refusal (SC-002).

## US2: members follow the spreadsheet

```bash
npx vitest run --project worker -t members
printf 'Name,Callsign,Email\nAnn,G0AAA,a@x.test\nBob,G0BBB,\nCat,MOIEP,\nDan,g4aja/m0pbz,\n' > members.csv
npm run refdata -- members sync --file members.csv
npm run refdata -- list add members M7NEW --from 2027-03-03 --reason "Joined 3 March, sheet not yet updated"
npm run refdata -- members why M7NEW --at 2027-03-02
npm run refdata -- members why M7NEW --at 2027-03-04
```

**Expected**: only callsigns stored; `MOIEP` rejected and reported with its row; `G4AJA/M0PBZ`
stored as G4AJA; M7NEW is not a member on 2 March and is on 4 March, opened by the organiser's
addition with its reason. The tests show overrides survive syncs, a sync removing over 20% is held
until `members confirm`, and membership is dated (SC-003).

## US3: invited clubs

```bash
printf 'M0ANA\nM0ANB\n' > andover.txt
npm run refdata -- list import invited --group ANDOVER andover.txt --reason "List from Andover ARC"
npm run refdata -- list show invited
npx vitest run --project worker --project refdata -t invited
```

**Expected**: each callsign stored with group ANDOVER; the Swindon and Andover leaderboards of the
WAE 2027 preset hold exactly their clubs' entrants.

## US4: shipped lists and full-list presets (002 T081)

```bash
npm run contest -- validate contests/presets/*.json contests/lists/*.json
npx vitest run --project rules-engine packages/rules-engine/test/golden/presets.test.ts
npm run refdata -- list show uk-ei-squares
```

**Expected**: 88 counties, 49 squares, 20 parishes, 121 postcode areas, each with source and
version; every historical preset scores its fixture with the full lists to hand-computed results.

## US5: reproducibility

```bash
npx vitest run --project worker -t reproducible
```

**Expected**: a contest scored, updated (country file and list) while open, closed and rebuilt from
its recorded versions gives byte-identical results, matching the fixture's hand-computed results,
even after a later country file that would change them (SC-004).

## US6 and budget

```bash
npm run refdata -- status
npm run bench          # includes the scheduled-step CPU gates and the daily rows-written simulation
```

**Expected**: status lists the country file, lists with revisions, sizes and last syncs, and the
shipped lists with sources; every step within budget (docs/FREE_TIER_BUDGET.md); a simulated
normal day writes far fewer than 10,000 rows (SC-006). `npx vitest run --project worker -t privacy`
shows no non-callsign sheet content in any stored row or log line (SC-007).

Remove `members.csv` and `andover.txt` afterwards.
