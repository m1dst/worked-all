# Quickstart: validating the Contest Rules Engine

Prerequisites: radio-kit checked out next to this repository (`../radio-kit`, linked with
`file:../radio-kit` until it is published), `npm ci`, and optionally the real AD1C `cty.dat` in
`.cache/cty.dat` (never committed; without it the CLI warns and uses the synthetic test file).
Run from the Worked All repository root. Last run in full: 2026-12-01 (002 T086).

`V` below stands for `npx vitest run --project rules-engine`.

## US1: scoring (WAE example)

```bash
F=contests/presets/__fixtures__/wae-core
npm run contest -- score   $F/contest.json --log $F/log-G0TST.adi --entrant G0TST
npm run contest -- explain $F/contest.json --log $F/log-G0TST.adi --entrant G0TST
$V packages/rules-engine/test/property
```

**Expected**: 15 points from 13 countries (CW 5 · Data 4 · Voice 6), as hand-computed in
`$F/README.md`: DL 20m CW, DL 20m FT8 and DL 40m SSB each score; the later DL 20m CW contacts are
"Already credited", naming DL1ABC on 1 February 2027; the Wales DMR contact scores in **Voice** (D10).
The property suite passes 1,000 random partitions and orderings (SC-002).

With the real country file, `ZZ9ZZ` resolves to Brazil (ZZ is a Brazilian prefix) rather than
"unknown" as in the synthetic file the fixture was designed for; it is "not counted" either way.

## US2: validation

```bash
npm run contest -- validate contests/presets/*.json     # 13 ✓, exit 0
$V packages/rules-engine/test/validator                 # broken-document suite
```

**Expected**: a document whose award names leaderboard "overal" fails with exit 1 and
`/awards/0/leaderboard: award "winner" refers to leaderboard "overal", which doesn't exist (did you mean "overall"?)`.

## US3: rules text

```bash
npm run contest -- rules contests/presets/wae-2027.json --cty contests/presets/__fixtures__/_shared/cty-test.dat
$V packages/rules-engine/test/golden
```

**Expected**: sections in order (At a glance, Who can enter, When, What counts, How you score,
Leaderboards and awards, Aim and notes); the mode-group table lists DMR under Voice; with the
synthetic country file the output is identical to `__fixtures__/wae-2027/rules.expected.md`. With
the real file, counts and names follow it (e.g. 73 European countries, "Fed. Rep. of Germany").

## US4: historical presets

```bash
$V packages/rules-engine/test/golden/presets.test.ts
npm test                                  # the same in Node, workerd and jsdom (FR-041)
```

**Expected**: all twelve historical presets and WAE 2027 match `expected.json`, including Members
2022 (3 credits for FM/SSB same day plus FM next day), Prefixes 2019 (PA0/PY2/P29 → 1 credit "P";
34 valid initials since engine 0.3.0), UK/EI 2018 (periods with their own bands), Counties 2015
(one award per entrant), and Europe 2021 (repeater contacts only in Assisted).

## US5–US7

```bash
$V packages/rules-engine/test/unit       # explain, boards, rank-awards, us7 (bonuses, aggregates), group multiplier
```

## Performance (SC-003, SC-004)

```bash
npm run bench           # workerd and Node: map 500 QSOs × 3 contests < 4 ms in workerd; no metric > 20% over baseline
npm run bench:preview   # 20,000 QSOs in headless Chromium at 4× CPU throttling < 5 s
```

The benchmarks are sensitive to other load on the machine: run them on a quiet workstation (or a
dedicated CI runner). On 2026-12-01 the same code measured 3.3–4.0 ms quiet and up to 5.5 ms while
other programs were busy. Figures and history: `docs/FREE_TIER_BUDGET.md`.

## Real data (in place of SC-008)

No historic contest data exists, so the 2025 reproduction (T082) is blocked. Instead, real 2026
club logs are replayed against four presets (T087):

```bash
npm run real-data:import -- "<path to SDARC Scrabble 2026 - Qso.csv>"   # writes git-ignored data/private/
$V packages/rules-engine/test/real-data
```

**Expected**: 7 passing tests; every entrant's total matches the independent oracle exactly after
the documented adjustments. Skipped when the data or `.cache/cty.dat` is absent.
