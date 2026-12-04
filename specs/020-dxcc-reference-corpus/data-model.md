# Data model: DXCC reference corpus

No stored data changes. In-memory and committed-file entities:

| Entity | Fields | Notes |
|---|---|---|
| CorpusCall | `call`, `kind` (`alias` \| `exact` \| `special` \| `extra`), `source` (the alias or exact entry, or the special case), `expected` (`{ primaryPrefix, continent, cqZone, ituZone }`, or `none:<reason>`, or `unknown:<reason>`, or null for `extra`) | built by `buildCorpus` |
| SpecialCase | `call`, `expect` (a primary prefix or `none:`/`unknown:` reason), `reason` | committed in `src/dxcc/corpus/special-cases.json`; synthetic calls only |
| Corpus | `version`, `calls: CorpusCall[]`, `skipped: { coveredByLonger: string[]; notCallsigns: string[]; notApplicable: string[] }` | `skipped` lists are counted in reports, never printed with real calls in committed files |
| CorpusReport | `version`, counts by kind, `agreed`, `disagreements: { call, kind, expected, actual }[]`, `extra: { call, actual }[]` | from `runCorpus(table, corpus)` |
| CorpusSummary | file version and date, size, entity count, counts by kind, agreement, machine and date, fixes | committed as `radio-kit/docs/corpus/cty-VER20261130.md`, counts only |
| BenchResult | load median (ms), 500-lookup median (ms), runs, file version, machine, date | printed by the benchmark; copied into the summary and Worked All's FREE_TIER_BUDGET |
