# Contract: radio-kit reads the entrant's own references

A local commit in `L:\Projects\Radio\SDARC\radio-kit`. No push, tag or visibility change (FR-016).

## `parseAdif` / `recordToQsoInput` with `{ extended: true }`

| ADIF record | `QsoInput` | `normalizeQso(...).qso.extra` |
|---|---|---|
| `<MY_POTA_REF:7>gb-0002` | `myPotaRef: 'gb-0002'` | `myPotaRef: 'GB-0002'` |
| `<MY_SOTA_REF:8>G/SP-004` | `mySotaRef: 'G/SP-004'` | `mySotaRef: 'G/SP-004'` |
| `<MY_WWFF_REF:8>gff-0020` | `myWwffRef: 'gff-0020'` | `myWwffRef: 'GFF-0020'` |
| `<MY_POTA_REF:15>GB-0030,GB-0031` | as logged | `myPotaRef: 'GB-0030,GB-0031'` (the list is kept; the engine picks the first) |
| field absent or empty | key absent | key absent |

- **Without `extended`:** none of the three keys appear (War Machines is unchanged).
- **`QSO_EXTENDED_FIELDS`:** gains the three names.

## Tests (kit)

- They are added to `src/adif/extended-fields.test.ts`: each row above, and the non-extended case.
- `npm test` passes in the kit.

## WorkedAll adoption

- Through the existing `file:` link, so no version change is needed.
- `contacts.ts` `EXTRA_COLUMNS` gains `myPotaRef → my_pota_ref`, `mySotaRef → my_sota_ref` and
  `myWwffRef → my_wwff_ref`.
- `npm run check:kit-link` still passes.
