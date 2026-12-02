# Contract: `@worked-all/refdata` and the Worker's reference-data services

Updated at implementation (T078) to the signatures as built. Times are Unix seconds.

## Package `packages/refdata` (pure; runs in Worker, browser and Node)

```ts
// CSV and callsigns
parseCsv(text: string, opts?: { maxBytes?: number /* 1 MB */; maxRows?: number /* 5,000 */ }): CsvTable   // RFC 4180; throws CsvError(code: 'too-large' | 'too-many-rows' | 'malformed')
readCallsignColumn(t: CsvTable, column: string, lineOffset?: number): {
  values: string[];                                   // unique base callsigns, sorted
  rejected: { row: number; value: string; reason: 'invalid-callsign' | 'empty' }[];   // value is "(not a callsign)" for free text
  normalised: { row: number; from: string; to: string }[];
}                                                     // throws RefdataError REFDATA_COLUMN_MISSING
validateCallsign(input: string): { base: string; normalised: string } | null

// Membership history (research R7, R8)
planSync(input: { open: OpenPeriod[]; overrides: Override[]; sheet: (string | { value: string; group: string })[];
  now: number; firstSync: boolean; by: string; holdAbove?: number /* 0.2 */; closedUntil?: Map<string, number> }): SyncPlan
planImport(input: { group: string; values: string[]; open: OpenPeriod[]; overrides: Override[]; now: number; by: string; closedUntil?; holdAbove? }): SyncPlan
planOverride(open: OpenPeriod[], o: Override, closedUntil?: number): SyncPlan
applyPlan(open: OpenPeriod[], plan: SyncPlan, newId: () => number): OpenPeriod[]
snapshotAt(name: string, periods: Period[], rev: number): ListSnapshot
memberAt(periods: Period[], value: string, at: number): boolean
keyOf(value: string, grp: string): string

// Country file (on radio-kit dxcc diff/update: diffCountryFiles, mergeDiffs, fetchCountryFile, checkSanity,
// splitCountryFile, mergeCompiledTables)
versionIdOf(marker: string): string                   // 'VER20261130' → '2026-11-30'
peekMarker(rawText: string): string | null
resolvesDifferently(oldT: CountryTable, newT: CountryTable, call: string): boolean
changedCallFilter(summary: CountryFileDiff): (call: string) => boolean   // never false for a changed call

// Contests and the engine
listsUsed(contest: Contest): string[]; uploadsCloseAt(contest: Contest): number
entrantContext(contest: Contest, ref: RefData, call: string, at: number): { group: string | null; lists: string[] }
assembleRefData(input: { countryTable; countryVersion; lists: ListSnapshot[] }): RefData

// Shipped lists (contracts/shipped-lists.md)
SHIPPED_LISTS: Readonly<Record<string, ShippedList>>
shippedSnapshot(name: string, version?: number): ListSnapshot   // earlier versions rebuilt from history
shippedEntries(list: ShippedList, version?: number): ShippedEntry[]
hasShippedVersion(version: string): boolean
validateShippedList(doc: unknown, fileName?: string): Promise<{ path: string; message: string }[]>
```

Errors carry stable `code`s (`RefdataError`): `REFDATA_VERSION_MISSING`, `REFDATA_LIST_NOT_FOUND`,
`REFDATA_FROZEN`, `REFDATA_INVALID`, `REFDATA_INVALID_CALLSIGN`, `REFDATA_COLUMN_MISSING`,
`REFDATA_NOT_FOUND`. Messages are en-GB and never include sheet contents other than callsigns.

## Worker services (`apps/worker/src/refdata/`, over D1)

```ts
createD1RefStore(db: D1Database): RefStore            // reads, statement builders, batch()

// Scheduled entry (R1): freeze, then at most one heavy step; logs one JSON line of counts
runRefdataJobs(env: WorkerEnv, now: number, deps?: { fetch?: typeof fetch; jobs?: JobHandlers }): Promise<JobSummary>
checkStage / advanceStage / runAllStages             // country file stages (country-stages.ts)
membersSyncJob, invitedSyncJob, pruneJob             // the other scheduled jobs

// Called by contest lifecycle (007/008)
registerContest(store, input: { contest: Contest; status: 'draft' | 'open' | 'closed'; now: number }): Promise<ContestRefPolicy>
assertCanOpen(store, contestId): Promise<void>        // REFDATA_VERSION_MISSING for a missing pinned country or list version
versionsInForce(store, contestId, at): Promise<{ country: string | null; lists: Record<string, string>; at: number }>
refDataFor(store, contestId, at): Promise<RefData>     // compiled table cached per isolate by version and hash

// Lists
syncFromText(store, src, { text, column, now, actor?, reason?, lineOffset? }) / syncFromUrl(store, src, { url, column, now, fetch })
confirmSync(store, { runId, actor, reason, now })     // refused if the list changed since the hold
addOverride / removeOverride(store, { list, call, group?, from?, reason, author, now })
withdrawOverride(store, { id, reason, author, now })
importList(store, { list, group, text, column?, reason, author, now })
listOverlap(store): Promise<{ value: string; groups: string[] }[]>

// Reads for pages (006) and entrants (004/006)
listSizes(store): Promise<Record<string, number>>      // public
listMembersAt(store, list, at): Promise<{ value: string; group?: string }[]>   // entrant session required at the HTTP layer (FR-019)
```

Every change that alters a list or applies a country file to an open, following, unfrozen contest
records the version applied, a public changelog entry (counts only) and a `rescore_requests` row
for feature 005.

## HTTP endpoints (implemented with features 004 and 006; contract fixed here)

| Method and path | Access | Returns |
|---|---|---|
| `GET /api/v1/refdata/summary` | public | country-file version in use, list names and sizes, last sync time |
| `GET /api/v1/refdata/lists/{name}` | signed-in entrant | entries (callsign, group) at now; 404 for unknown lists; 401 without a session |
| `GET /api/v1/contests/{id}/changelog` | public | changelog entries (007 adds its kinds) |

Error codes: `REFDATA_LIST_NOT_FOUND`, `REFDATA_VERSION_MISSING`, `UNAUTHENTICATED` (kit).
