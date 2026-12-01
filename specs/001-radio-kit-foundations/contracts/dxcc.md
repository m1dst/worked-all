# Contract: `@sdarc/radio-kit/dxcc`

## API

```ts
parseCountryFile(text: string, opts: { source: string }): CountryFile          // throws CountryFileError { line, message }
compileCountryTable(file: CountryFile): CompiledCountryTable                     // deterministic JSON-safe object
loadCompiledTable(json: CompiledCountryTable): CountryTable                      // validates format tag; O(size)
lookup(table: CountryTable | CountryFile, call: string): LookupResult
wpxPrefix(call: string): string | null
diffCountryFiles(a: CountryFile, b: CountryFile): CountryFileDiff
checkForUpdate(opts: {
  current: CountryFile | null,
  fetch: typeof fetch,                     // injected: kit performs no I/O by itself
  url?: string,                            // default https://www.country-files.com/cty/cty.dat
  ifModifiedSince?: string,
  userAgent?: string,                      // default "radio-kit-cty-updater"; never personal data
}): Promise<UpdateResult>
```

All functions except `checkForUpdate` are pure and synchronous. Types are in [../data-model.md](../data-model.md).

## File grammar (AD1C `cty.dat` family)

- Lines starting `#` are comments.
- **Header**: eight `:`-terminated fields: name (col 1–26), CQ zone, ITU zone, continent,
  latitude (+N), longitude (**+W**, converted to +E), UTC offset (**sign inverted** in file,
  converted), primary prefix (leading `*` = CQ/WAE-only).
- **Aliases**: following lines, comma-separated, last one ends with `;`. Each alias is
  `[=]PREFIX_OR_CALL` followed by optional overrides in any order: `(cq)`, `[itu]`, `<lat/lon>`,
  `{CONT}`, `~utc~`.
- `=` marks an exact callsign. `=VERyyyymmdd` is the version marker: it is recorded as
  `version` and never matched as a callsign.

## Lookup algorithm

1. `normalizeCallsign`. Invalid → `{kind:"unknown", reason:"invalid-callsign"}`.
2. **Exact call** match on the full call (as listed, including any `/` part) → result.
3. Split on `/` (max 3 segments). Remove suffix designators that never change entity:
   `P M A QRP QRPP LH B J E` and any segment of 3+ characters with no digit that is not a known prefix.
   `MM` → `{kind:"none", reason:"maritime-mobile"}`; `AM` → `aeronautical-mobile`.
4. If a remaining non-base segment matches a known prefix (e.g. `F`, `EA8`, `VP2E`), it decides
   the entity. If it is a single digit, the base call decides the entity and the digit replaces
   the call-area digit for zone overrides (e.g. `W1ABC/4`).
5. Longest-prefix match of the deciding string against aliases. Apply that alias's overrides.
6. No match → `{kind:"unknown", reason:"no-match"}`.

Deterministic, with no dependence on map iteration order (prefixes compared by length, then lexically).

## WPX prefix (CQ WPX rules §V.C.1, research R8)

| Input | Output | Rule |
|---|---|---|
| `N8BJQ`, `WD8ABC`, `OE25ABC`, `LY1000X` | `N8`, `WD8`, `OE25`, `LY1000` | letters/numerals up to the last digit of the first group |
| `N8BJQ/W1`, `EA8/DL1ABC` | `W1`, `EA8` | portable designator becomes the prefix |
| `PA/N8BJQ`, `F/M1DST` | `PA0`, `F0` | designator without digits: zero after the second letter (after the only letter for 1-letter designators; documented interpretation) |
| `XEFTJW`, `RAEM` | `XE0`, `RA0` | call without digits: zero after the first two letters |
| `N8BJQ/P`, `/M`, `/MM`, `/AM`, `/A`, `/E`, `/J`, `/QRP` | as without the suffix | not prefixes |
| `N8BJQ/3` | `N3` | single digit replaces the call's digit (documented interpretation) |

## Update and diff

- `checkForUpdate` sends a conditional GET. It returns `rejected` without throwing on network
  failure, a parse error, a version that is not newer, or a sanity failure (entities < 95% or
  aliases < 90% of current). It never mutates `current`.
- `diffCountryFiles.continentMoves` lists every exact call or prefix whose resolved continent
  changed, which is the input to Worked All's targeted rebuild (spec 002 FR-032).

## Test obligations

- Synthetic fixture files covering every grammar feature, plus malformed variants with expected line numbers.
- Table-driven lookup and WPX tests for every row above and every spec 001 edge case.
- Property test: `lookup(compile(parse(f)), c) == lookup(parse(f), c)` for generated calls.
- Reference-corpus test, ≥ 2,000 calls, 100% agreement (research R9), before each `dxcc` release. An optional SdarcFunctions comparison is informational only (D11).
- Benchmarks on workerd: table load < 2 ms; 500 lookups < 1 ms.
