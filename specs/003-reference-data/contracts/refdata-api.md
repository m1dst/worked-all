# Contract: `@worked-all/refdata` and the Worker's reference-data services

## Package `packages/refdata` (pure; runs in Worker, browser and Node)

```ts
// CSV and callsigns
parseCsv(text: string, opts?: { maxBytes?: number; maxRows?: number }): CsvTable            // RFC 4180; throws CsvError(code: 'too-large' | 'too-many-rows' | 'malformed')
readCallsignColumn(t: CsvTable, column: string): {
  values: string[];                                   // unique base callsigns, sorted
  rejected: { row: number; value: string; reason: 'invalid-callsign' | 'empty' }[];
  normalised: { row: number; from: string; to: string }[];
}                                                     // throws ColumnMissing when the column isn't in the header

// Membership history (research R7, R8)
planSync(input: {
  open: OpenPeriod[]; overrides: Override[]; sheet: string[] | { value: string; group: string }[];
  now: number; firstSync: boolean; holdAbove?: number /* default 0.2 */;
}): SyncPlan                                         // pure; planSync on its own result's state yields an empty plan
planImport(list: string, group: string, values: string[], open: OpenPeriod[], now: number): SyncPlan   // replace one club's entries
snapshotAt(name: string, periods: Period[], rev: number): ListSnapshot                         // engine input
memberAt(periods: Period[], value: string, at: number): boolean

// Country file (on top of radio-kit dxcc diff/update, 001 T042/T043)
versionIdOf(marker: string): string                   // 'VER20261130' → '2026-11-30'
peekMarker(rawText: string): string | null            // string search, no parse
resolvesDifferently(oldT: CountryTable, newT: CountryTable, call: string): boolean   // entity or continent differs
changedCallFilter(summary: CountryFileDiff): (call: string) => boolean               // cheap pre-filter: may say true for unaffected calls, never false for affected ones

// Shipped lists
SHIPPED_LISTS: Readonly<Record<string, ShippedList>>  // from contests/lists/*.json
shippedSnapshot(name: string, version?: number): ListSnapshot   // default: current; earlier versions rebuilt from `history`; throws REFDATA_VERSION_MISSING for an unknown version

// Reference snapshot for the engine (FR-030)
assembleRefData(input: { countryTable: CountryTable; countryVersion: string; lists: ListSnapshot[] }): RefData
```

Errors carry stable `code`s; messages are en-GB and never include sheet contents other than the
callsign values concerned.

## Worker services (`apps/worker/src/refdata/`, over D1)

```ts
// Store
createD1RefStore(db: D1Database): RefStore

// Scheduled entry (R1): runs due jobs, at most one heavy step, returns a summary for logs
runRefdataJobs(env: Env, now: number, deps?: { fetch?: typeof fetch }): Promise<JobSummary>

// Called by contest lifecycle (007/008)
registerContest(store, policy: ContestRefPolicy): Promise<void>       // create or amend; validates pinned version exists for open contests
assertCanOpen(store, contestId: string): Promise<void>                 // throws REFDATA_VERSION_MISSING
refDataFor(store, contestId: string, at?: number): Promise<RefData>   // snapshot in force for the contest at `at` (default now; frozen contests use frozen versions); compiled table cached per isolate by version
versionsInForce(store, contestId: string, at?: number): Promise<{ country: string; lists: Record<string, string> }>

// Reads for pages (006) and entrants (004/006)
listSizes(store): Promise<Record<string, number>>                      // public
listMembersAt(store, list: string, at: number): Promise<{ value: string; group?: string }[]>   // entrant session required at the HTTP layer (FR-019)
```

## HTTP endpoints (implemented with features 004 and 006; contract fixed here)

| Method and path | Access | Returns |
|---|---|---|
| `GET /api/v1/refdata/summary` | public | country-file version in use, list names and sizes, last sync time |
| `GET /api/v1/refdata/lists/{name}` | signed-in entrant | entries (callsign, group) at now; 404 for unknown lists; 401 without a session |
| `GET /api/v1/contests/{id}/changelog` | public | changelog entries (007 adds its kinds) |

Error codes: `REFDATA_LIST_NOT_FOUND`, `REFDATA_VERSION_MISSING`, `UNAUTHENTICATED` (kit).
