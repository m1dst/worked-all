# Quickstart: validating the Contest Rules Engine

Prerequisites: radio-kit v0.1 available (tag, or `npm link` during development); a local
`cty.dat` (001 quickstart). Run from the Worked All repository root.

## US1: scoring (WAE example)

```bash
npm test -w @worked-all/rules-engine -- score
npm run contest -- score contests/presets/wae-2027.json --log contests/presets/__fixtures__/wae-2027/log-dl.adi --entrant G0TST
```

**Expected**: DL 20m CW, DL 20m FT8 and DL 40m SSB score 3 points; the second DL 20m CW is
`ALREADY_CREDITED`, naming the first. A DMR contact scores in **Voice** (D10). The property suite
(`npm test -- property`) passes 1,000 random partitions and orderings (SC-002).

## US2: validation

```bash
npm run contest -- validate contests/presets/*.json          # all valid
npm test -w @worked-all/rules-engine -- validator             # broken-document suite
```

**Expected**: e.g. `/awards/0/leaderboard: award "winner" refers to leaderboard "overal", which doesn't exist (did you mean "overall"?)`.

## US3: rules text

```bash
npm run contest -- rules contests/presets/wae-2027.json > /tmp/wae-2027.md
npm test -w @worked-all/rules-engine -- golden
```

**Expected**: sections in order (At a glance, Who can enter, When, What counts, How you score,
Leaderboards and awards, Aim and notes); the mode-group table lists DMR under Voice; matches
`rules.expected.md`.

## US4: historical presets

```bash
npm test -w @worked-all/rules-engine -- presets
```

**Expected**: all twelve historical presets and WAE 2027 match `expected.json`, including Members
2022 (3 credits for FM/SSB same day plus FM next day), Prefixes 2019 (PA0/PY2/P29 → 1 credit "P"),
UK/EI 2018 (periods with their own bands), Counties 2015 (one award per entrant), and Europe 2021
(repeater contacts only in Assisted).

## US5–US7

```bash
npm run contest -- explain contests/presets/wae-2027.json --log <fixture> --entrant G0TST   # every reason code
npm test -w @worked-all/rules-engine -- rank awards bonuses aggregates
```

## Performance (SC-003, SC-004)

```bash
npm run bench -w @worked-all/rules-engine          # workerd: map 500 QSOs × 3 contests < 4 ms
```

Browser preview of 20,000 QSOs: measured in feature 005's upload page on a mid-range phone profile.

## Historical reproduction (SC-008, only with D4 data)

```bash
npx tsx scripts/wae2025-reproduce.ts --data data/private/wae2025 --cty data/private/cty-2025.dat
```
