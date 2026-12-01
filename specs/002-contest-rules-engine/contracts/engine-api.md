# Contract: `@worked-all/rules-engine` public API

All functions are pure and synchronous unless marked `async`. Types: [../data-model.md](../data-model.md).

```ts
// Documents
validateContest(doc: unknown): { ok: true; contest: Contest; warnings: Issue[] } | { ok: false; errors: Issue[]; warnings: Issue[] }
rulesHash(contest: Contest): Promise<string>                         // SHA-256 of canonical JSON (kit canonicalJson)
contestJsonSchema(): object                                          // generated draft 2020-12 schema

// Compilation (cache by cc.cacheKey)
compileContest(contest: Contest, ref: RefData): CompiledContest      // throws only on a refdata mismatch (e.g. missing list)

// Per QSO (incremental unit)
enrichQso(cc: CompiledContest, qso: NormalizedQsoWithExtras): EnrichedQso
mapQso(cc: CompiledContest, eq: EnrichedQso, entrant: EntrantContext): CandidateCredit[]   // ≤ one per board
explainQso(cc, eq, entrant, winners?: WinnerLookup): Explanation[]                          // one per visible board

// Merge and reduce (per entrant, per board)
compareCredits(a: CandidateCredit, b: CandidateCredit): number       // total order: qsoAt, then fingerprint
winnersOf(candidates: Iterable<CandidateCredit>): Map<string /*board|key*/, CandidateCredit>
reduceBoard(cc, boardId: string, winners: Iterable<CandidateCredit>, entrant: EntrantContext): Score

// Contest-wide
rankBoard(cc, boardId: string, scores: Score[]): Standing[]          // applies firstToComplete, tie-breaks
allocateAwards(cc, standings: Record<string, Standing[]>): AwardResult[]

// Reference data change (FR-032)
reclassify(ccOld: CompiledContest, ccNew: CompiledContest, eq: EngineQso, entrant): boolean   // does this QSO's credit set change? (raw QSO: enrichment depends on the reference data)
checkDeclarationChange(cc, entrant, proposed): Issue[]   // see below

// Rules text
renderRules(cc: CompiledContest, opts?: { locale: "en-GB"; changelog?: ChangeEntry[] }): RulesView   // "Changes" section only when changelog is non-empty
rulesViewToMarkdown(view: RulesView): string

// Entry declarations (US7 AS3)
checkDeclarationChange(cc: CompiledContest, entrant: EntrantContext, proposed: Record<string, string>): Issue[]   // codes DECLARATION_LOCKED, DECLARATION_UNKNOWN_OPTION
```

## Invariants (each one has a property test)

1. **Partition invariance**: for any partition `P` of a QSO multiset `Q`,
   `reduce(winnersOf(⋃ map(p)))` = `reduce(winnersOf(map(Q)))`.
2. **Order invariance**: `winnersOf` is independent of iteration order.
3. **Purity**: identical inputs give deep-equal outputs. No reads of `Date.now`, `Math.random` or globals.
4. **Explain consistency**: `explainQso(...).outcome === "counted"` if and only if the QSO's candidate credit for that board is the winner.
5. **Text consistency**: every predicate, dimension and aggregate in a contest appears in `renderRules` output (registry coverage test).
6. **Totality**: `mapQso` never throws for any `NormalizedQso` and any valid contest.
7. **Award policy**: with `oneAwardPerEntrant`, no entrant appears in two `AwardResult`s.

## Error handling

`validateContest` returns issues and never throws on bad input. `compileContest` throws
`RefDataError` when a referenced list or country table is missing (an operational error, not a
user one). No other function throws for well-typed input.
