# Contract: the corpus and the benchmark

## Library (`@sdarc/radio-kit/dxcc`)

```text
buildCorpus(file: CountryFile, opts?: { specialCases?: SpecialCase[]; extraCalls?: string[] }): Corpus
runCorpus(table: CountryTable, corpus: Corpus): CorpusReport
SPECIAL_CASES: readonly SpecialCase[]      // the committed list
```

- `buildCorpus` never calls `lookup`; expectations come from the file (research R2).
- `runCorpus` calls `lookup` once per call. A call agrees when:
  - expected an entity: `kind === 'entity'` and `primaryPrefix`, `continent`, `cqZone`, `ituZone`
    all equal;
  - expected `none:<reason>` or `unknown:<reason>`: that kind and reason.
- `extra` calls are reported with their result, never counted as disagreements.

## Command

```text
npm run corpus -- --cty <file> [--extra <calls.txt>] [--json]
```

Prints: `version VER20261130 (2026-11-30)`, then counts by kind, then `agreement: N/N (100%)`, then
each disagreement (call, expected, actual). Exit 0 at 100%, 1 otherwise, 2 on a bad file. Writes
nothing to disk. `--json` prints the CorpusReport.

## Benchmark

```text
npm run bench        # kit; Workers runtime
```

Prints: `[bench] dxcc VER20261130: load 3.1 ms (001 target 2 ms; Worked All budget 4 ms), 500 lookups 0.4 ms (target 1 ms)`.
Asserts, on medians: 500 lookups < 1 ms (raw calls, so normalisation is included); load ≤ 4 ms,
rerun once on a miss. Skips with a notice when `.cache/cty.dat` is absent.
