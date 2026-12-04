# Research: DXCC reference corpus

Survey on 2026-12-04: radio-kit at `57ed497`; the real file at `radio-kit/.cache/cty.dat`
(git-ignored; version 20261130; 107,562 bytes; 346 entities; about 2,800 exact calls).

## R1. Where the corpus lives

- **Decision:** a library function in the kit, `buildCorpus(file, { specialCases, extraCalls })` in
  `src/dxcc/corpus.ts`, exported from `@sdarc/radio-kit/dxcc`; a test, `src/dxcc/corpus.test.ts`
  (project `pure`, Node); and a command, `scripts/corpus.ts` (`npm run corpus -- --cty <file>
  [--extra <calls.txt>]`). 001 named `tools/corpus/build.ts`; `scripts/` is where the kit's other
  commands live (`release-check.ts`), so the command goes there.
- **Rationale:** a library function lets the test, the command and a product (Worked All could run
  it on each new file it imports) share one copy.

## R2. Building the expected results

- **Decision:** expected values come from the parsed file only: the alias's entity, then its
  overrides (continent, CQ zone, ITU zone), exactly as the file states them. The corpus never calls
  `lookup` to decide what's expected.
- **Alias calls:** for each alias prefix `P`, try suffixes in a fixed order (`1ZZ`, `0ZZ`, `9ZZ`,
  `ZZ`, `1QQ`, `0QQ`, `9QQ`, `QQ`, `2XX`…) and take the first `P + suffix` that:
  - is a valid callsign by the kit's own callsign rules (`baseCallsign` isn't null); and
  - has no alias in the file longer than `P` that is a prefix of it, and isn't an exact call.

  An alias with no such suffix is reported as "covered by longer aliases", with the count.
- **Exact calls:** each `=CALL` is expected to resolve to its own entry. Exact calls that aren't
  valid callsigns by the kit's rules (if any) are reported separately as "not callsigns".
- **Duplicates:** the parser keeps the first (001's rule), so the corpus expects the first.
- **Rationale:** D11 makes the file the reference. Building expectations independently of `lookup`
  is what makes a disagreement mean something.

## R3. Special cases

- **Decision:** `src/dxcc/corpus/special-cases.json`, each entry `{ call, expect, reason }` where
  `expect` is an entity's primary prefix (for example `EA8`) or `none:maritime-mobile`,
  `none:aeronautical-mobile`, `unknown:invalid-callsign`. A case whose expected entity isn't in the
  file being run is counted as "not applicable", so the same list runs against the synthetic
  fixture and the real file. Cases (synthetic calls only):
  - `EA8/DL1ABC/P` → EA8 (the location prefix decides; `/P` is an operating suffix);
  - `DL1ABC/MM`, `DL1ABC/AM` → none (maritime, aeronautical mobile);
  - `M1ABC/QRP`, `M1ABC/P`, `M1ABC/M` → G;
  - `M1ABC/3` → G (a call-area digit doesn't move England);
  - `UA1ABC/9` → UA9 (a call-area digit that does: European to Asiatic Russia);
  - `GB2XYZ` (special event) → G;
  - `2E0ABC` → G;
  - `VER20261130` → not an exact call (the version marker), resolved by prefix or unknown, never as
    the marker;
  - `RAEM` (no digit) → `unknown:invalid-callsign`: the kit's callsign rules (both products) reject
    calls without a digit, so lookup returns "invalid callsign" (checked 2026-12-04:
    `baseCallsign('RAEM')` is null). Their WPX prefix is a separate function (`wpxPrefix`). Recorded
    as a known limitation in the summary; changing the callsign rules would be the owner's decision
    (analysis I1).

  Each case's reason cites 001's edge cases or AD1C's file conventions.

## R4. The synthetic fixture

- **Decision:** the test always runs the corpus against `fixtures/cty/basic.dat` (16 entities) with
  the special cases that apply, requiring 100% agreement but no minimum size; it also runs against
  `.cache/cty.dat` when present, requiring 100% agreement and at least 2,000 calls, and otherwise
  logs that it skipped the real file. One self-check corrupts one alias's entity in memory and
  expects the run to name that call.

## R5. The summary

- **Decision:** `docs/corpus/cty-VER20261130.md`: the file's version and date, its size and entity
  count, calls by kind (alias, exact, special, not applicable, covered by longer aliases, not
  callsigns), agreement, the machine and date of the run, and any kit fixes with their commits. No
  callsign from the file appears in it, only counts (ADR-0005; terms unconfirmed, 001 T056).

## R6. The benchmark

- **Decision:** `bench/dxcc.bench-test.ts` in a new kit Vitest project `bench`, in the Workers
  pool (like the existing `workers` project), opt-in through `npm run bench`, not part of
  `npm test`. The real file comes in at build time with `import.meta.glob('../.cache/cty.dat',
  { query: '?raw' })`, as Worked All's `refdatafor.bench-test.ts` does; without it the test skips
  with a notice. It measures, as medians of 20 runs after a warm-up:
  - **load:** `loadCompiledTable(JSON.parse(json))` of the compiled table;
  - **500 lookups:** `lookup` over 500 corpus calls (a mix of alias, exact and special calls), given
    raw, in mixed case with stray spaces, so the timing includes normalisation (`lookup` normalises
    each call itself), as 001 SC-004 asks (analysis I2).

  Targets from 001: load < 2 ms; 500 lookups < 1 ms. The test asserts the lookup target and
  Worked All's budget for load (≤ 4 ms, FREE_TIER_BUDGET) on the medians, rerunning once on a miss
  because the load time is sensitive to machine load (analysis R1), and prints both against 001's
  targets. The benchmark is opt-in and not part of `npm test`.
- **If load misses 2 ms:** try making it faster without changing results. Candidates: building the
  two maps from arrays instead of `Object.entries` of a large object, and a smaller compiled
  form. A change keeps the same `CompiledCountryTable` format or adds a new one beside it, and the
  whole corpus must agree before and after. If 2 ms still isn't reached, put the target to the
  owner with the measurements (adopting Worked All's ≤ 4 ms budget is the likely option).
- **Rationale:** 001's Node probe measured load 4.1 ms; Worked All measured 3.3–4.75 ms in workerd.
  The load happens once per isolate (cold start), far inside the 1 s startup limit.

## R7. Fixes

- **Decision:** a disagreement is a kit bug unless the file itself is inconsistent. Each fix is a
  local kit commit with a test using a synthetic call. Before a fix, Worked All's golden and real-
  data tests (AC1, AC6 and the scrabble real-data test) are run against it; if a published
  contest's results would change, the owner decides first.
