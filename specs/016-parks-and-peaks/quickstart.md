# Quickstart: validating Worked All Parks & Peaks

Everything runs locally against synthetic data. Nothing deploys.

## Prerequisites

- `npm ci` in WorkedAll. radio-kit is used through its `file:` link, so the kit change from
  [contracts/kit-adif.md](contracts/kit-adif.md) is picked up with no install step.
- In the kit (`L:\Projects\Radio\SDARC\radio-kit`), `npm test` passes, including the new
  extended-field cases.

## 1. The engine (US1, US2, US4)

```sh
npm test -- --project rules-engine --project rules-engine-workers --project rules-engine-browser
```

Expect:
- the `firstOf`, own-reference, reference-list and `eachValue` unit tests to pass
  ([contracts/engine.md](contracts/engine.md));
- every existing preset still to score to its `expected.json` and render its `rules.expected.md`
  (FR-013);
- the incremental-equals-rebuild property test to pass with bonus credits.

## 2. The preset (US1–US3)

```sh
npm test -- scheme-library
npm run admin -- contest new --from parks-peaks-2028 --id parks-peaks-2029 --out .cache/parks-peaks-2029.json
npm run admin -- contest check .cache/parks-peaks-2029.json
npm run admin -- contest preview contests/presets/parks-peaks-2028.json --logs contests/presets/__fixtures__/parks-peaks-2028
npm run admin -- contest rules contests/presets/parks-peaks-2028.json
```

Expect:
- the new file to check clean;
- the preview to show G0TST 15, M0KYB 11 (1 reference, plus "Places activated: 2" for 10 points)
  and G4AND 6, as in [contracts/preset.md](contracts/preset.md);
- the rules page to state the order and the bonus.

## 3. Upload and storage (US2, FR-005, FR-014)

```sh
npm test -- --project worker own-refs migration-0009
```

Expect:
- migration 0009 to add the three columns;
- an upload to store `MY_POTA_REF`, `MY_SOTA_REF` and `MY_WWFF_REF`;
- a repeat upload to fill an empty own reference but never overwrite one;
- a log from before 016 to score unchanged;
- no public response to contain an own reference.

## 4. The playground (US3)

```sh
npm run playground
```

Choose **Worked All Parks & Peaks 2028**, add its sample logs, and check the standings: G0TST 15,
M0KYB 11, G4AND 6.

## 5. The whole gate

```sh
npm run typecheck && npm run lint && npm test && npm run build
npm run check:migrations && npm run check:kit-link && npm run check:portability
npm run acceptance -- --no-browser
```

Expect `acceptance` to report the same status as before 016 (SC-006).
