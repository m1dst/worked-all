# Contract: Engine (012)

```ts
// registry/fields.ts (group 'worked', type 'string')
suffixLetter: the last letter after the last digit of baseCallsign(worked call), or undefined
  G4ABC → 'C'   M0KYB/P → 'B'   F/G4ABC → 'C'   GB2RS → 'S'   2E0LMI → 'I'
  GB1900 → undefined (no letter after the last digit)   no base call → undefined

ENGINE_VERSION = '0.7.0'
```

- **Validation:**
  - `entity.of: 'suffixLetter'` and `where: { suffixLetter: … }` validate like other string fields.
  - A `values` valid set of single letters is accepted with no warning.
- **Rules text:** the "What counts" sentence for the field is "Each contact counts for the last
  letter of the worked callsign's suffix: G4ABC counts as C, and M0KYB/P counts as B." The worked
  example uses the field's own examples.
- **Explanations:** a contact with no value fails as other absent entity fields do, with the field
  named.
- **Unchanged:** the schema (`contest@1`), every other field, and every earlier golden.
