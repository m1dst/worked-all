# Contract: radio-kit `imports` (pulled forward from 001 T064, T069)

This lives in the local radio-kit, committed locally. Pushing to the private repository needs the
owner's approval.

## Server

```ts
interface ImportBatchRequest { importToken: string; batchIndex: number; batchCount: number; mode: 'merge' | 'replace'; scopes?: string[]; source?: string; records: unknown[] }
parseImportBatch(body: unknown, limits: { maxRecords: number; maxBatches: number; maxScopes: number; tokenPattern?: RegExp; recordShape(r: unknown): boolean }): ImportBatchRequest   // VALIDATION_FAILED on bad shape

interface ImportStore<R> {
  /** Validate and prepare records for this batch (product rules); invalid ones are reported, not thrown. */
  prepare(records: unknown[], ctx: { playerId: number; now: number }): Promise<{ accepted: R[]; rejections: { index: number; code: string }[]; fingerprints: string[] }>;
  /** Statements that store the accepted records for import `importId`, run in the same transaction as the protocol's own. */
  applyStatements(accepted: R[], ctx: { playerId: number; importId: string; now: number; firstBatchOfImport: boolean }): Promise<D1PreparedStatement[]>;
  /** Statements run once when a replace import completes (nonce-guarded by the kit). */
  finaliseReplaceStatements(ctx: { playerId: number; importId: string; scopes: string[]; nonce: string; now: number }): D1PreparedStatement[];
}

handleImportBatch<R>(db: D1Database, req: ImportBatchRequest, ctx: { playerId: number; now: number }, store: ImportStore<R>)
  : Promise<{ status: ImportStatus; batch: { index; accepted; duplicate; rejected; alreadyReceived }; rejections; completedNow: boolean; removed?: number }>
importStatus(db, importId, playerId): Promise<ImportStatus | null>
recentImports(db, playerId, limit = 25): Promise<ImportStatus[]>
```

- **Product independence:** the protocol counts duplicates with the store's `fingerprints` against
  the product's own table through a callback, `countExisting(db, playerId, fingerprints)`. It never
  names product tables.
- **War Machines compatibility:** the War Machines adapter keeps its current behaviour exactly; its
  `imports.test.ts` cases are ported to `src/imports/imports.test.ts` against a test store.

## Browser

```ts
sendImport({ api, records, batchSize, mode, scopes, importToken, knownImportId?, onProgress, signal? }): Promise<{ status: ImportStatus; rejections; responses }>
newImportToken(): string
```

- **Resume:** skips batches the server already lists in `batchesReceived`.
- **Retries:** transient failures only (network, 429, ≥ 500), up to 3 times. It waits for
  `Retry-After` (capped at 60 s), otherwise `2^attempt` seconds.
- **Order:** batches are sent in order.
