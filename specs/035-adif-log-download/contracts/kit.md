# radio-kit contract: ADIF writer (`@sdarc/radio-kit/adif`)

Released in radio-kit v0.11.0 (2026-12-16). v0.10.0 had already been tagged on 2026-12-14 for War
Machines' mode groups.

```ts
/** One field, `<NAME:LEN>value ` (LEN in UTF-8 bytes). '' for null/undefined/''. RangeError unless the name is [A-Za-z0-9_]+ (what parseAdif reads). */
export function adifField(name: string, value: string | number | null | undefined): string;

export interface AdifHeaderOptions {
  programId: string;          // e.g. 'WorkedAll'
  programVersion?: string;
  createdAt?: number;         // epoch seconds, UTC; omitted → no CREATED_TIMESTAMP
  text?: string;              // first line, before any tag
}
/** Header ending `<EOH>\n`, with ADIF_VER 3.1.4. */
export function adifHeader(options: AdifHeaderOptions): string;

export interface AdifQso {
  call: string;
  qsoAt: number;              // epoch seconds, UTC → QSO_DATE + TIME_ON (HHMMSS)
  band?: string | null;
  mode: string;
  submode?: string | null;
  station?: string | null;    // STATION_CALLSIGN
  operator?: string | null;
  grid?: string | null;       // GRIDSQUARE
  // extended, same keys as QsoInput's extended set:
  propMode?, satName?, potaRef?, sotaRef?, wwffRef?, iota?, sig?, sigInfo?, state?, cnty?, txPwr?,
  myGrid?, bandRx?, myPotaRef?, mySotaRef?, myWwffRef?: string | null;
  /** Extra fields written as given after the standard ones, e.g. { APP_WORKEDALL_X_Y: 'v' }. */
  extra?: Readonly<Record<string, string | number>>;
}
/** One record ending `<EOR>\n`, fields in a fixed order, empty values left out. */
export function qsoToAdif(qso: AdifQso): string;
```

## Guarantees (kit tests)

- **Round trip**: for every record of the kit's ADIF fixtures (edge cases and the War Machines
  characterisation set), `recordToQsoInput(parseAdif(header + qsoToAdif(x)).records[0], { extended: true })`
  gives back the same values. Covers non-ASCII values, values containing `<` and `>`, and empty
  values.
- A byte-length test with multibyte values (`ÄÖÜ`, emoji) shows LEN counts UTF-8 bytes.
- Output is deterministic: the same input gives the same string.
- Pure: no DOM, no Node built-ins. It runs in Workers, browsers and Node like the parser.
- Bench case: 100k `qsoToAdif` calls, recorded in the kit's bench notes.

The kit CHANGELOG entry goes under "Added" for the tag, "For Worked All's ADIF log download (spec
035)".
