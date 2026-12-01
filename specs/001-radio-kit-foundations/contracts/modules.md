# Contract: Public modules of `@sdarc/radio-kit`

Each subpath export, its public surface, and where it comes from in War Machines (`cc0b1c7`).
Anything not listed is internal. "Same behaviour" means War Machines' existing tests pass unchanged.

| Module | Public surface (summary) | Origin | Release |
|---|---|---|---|
| `adif` | `parseAdif(text, opts)`, streaming `AdifTokenizer`, `extractQsoRecords()` returning `QsoInput` with the **extended optional fields** `propMode, satName, potaRef, sotaRef, wwffRef, iota, sig, sigInfo, state, cnty, txPwr, myGrid, bandRx` | `packages/adif-parser/src/index.ts` | v0.1 |
| `ham` | `normalizeCallsign`, `baseCallsign`, `isValidCallsign`, `isValidBaseCallsign`; `BANDS`, `normalizeBand`, `bandFromFrequency`; `normalizeMode`; `parseAdifDateTime`, `compactUtc`, `isoUtc`; `parseLocator`, **new** `locatorCentre(locator) → {lat, lon}` and `distanceKm(a, b)` (great-circle, for Worked All distance scoring); `canonicalJson`; `normalizeQso`, `resolveStation` (operator credit, ADR-0018), `qsoFingerprint`, `isQsoInputShape`; `sha256Hex`, `toHex` | `packages/shared/src/{callsign,bands,time,locator,qso,hash}.ts` | v0.1 |
| `dxcc` | see [dxcc.md](dxcc.md) | new (port of SdarcFunctions `PrefixProcessorService`) | v0.1 |
| `auth` | `createAuth(identity, env)` → `{ register, login, logout, rotateKey, issueRecovery, redeemRecovery, requireSession, optionalSession }`; key helpers `formatAccessKey(identity, raw)`, `normalizeAccessKey(identity, input)`, `encodeCrockford`; `rateLimit(bucket, window, max)` | `apps/worker/src/auth/*`, `packages/shared/src/keys.ts` | v0.2 |
| `http` | `Router`, `readJson(req, maxBytes)`, `jsonResponse`, `errorResponse`, `HttpError`, `KIT_ERROR_STATUS`, `defineErrorCodes`, `ERROR_HINTS`, `securityHeaders()`, `checkCsrf(req, allowedOrigins)` | `apps/worker/src/http/*`, `packages/shared/src/errors.ts` | v0.2 |
| `imports` | `handleImportBatch({ db, player, batch, identity, apply })` where the product supplies `apply(records, mode) → counters`; `finaliseReplace()`; wire types `ImportBatchRequest/Response` | batch protocol parts of `apps/worker/src/routes/imports.ts`, ADR-0011 | v0.2 |
| `ops` | `runSetup(productConfig)`, `runDeploy`, `runDoctor`, `runBackup`, `runRestore`; libs `manifest`, `wrangler`, `d1`, `cloudflare`, `provision`, `prompt`, `args`, `cli`, `git`, `smoke`, `backup-crypto`; `check-kit-pin`, `check-migrations`, `check-portability` | `scripts/*.ts`, `scripts/lib/*.ts` | v0.1 (`check-kit-pin`), v0.3 (rest) |
| `web` | `createRouter`, `ApiClient` (error envelope), `<KeyDialog>`, `<RememberKey>`, `rememberedKey` storage helpers, `createAdifParseWorker()` | `apps/web/src/lib/{router,api,remembered-key}.ts*`, `components/{KeyDialog,RememberKey}.tsx`, `features/upload/parser.worker.ts` | v0.3 |
| `testing` | `syntheticCtyFile(spec)`, ADIF builders, D1 test schema loader, `fakeFetch` | new | v0.1+ |

## Deliberate behaviour changes from War Machines (`ham`)

Approved by the club on 2026-12-01 after the Scrabble 2026 real-data replay (002 T087). When War
Machines migrates (US2), its tests covering these cases are updated, not the kit:

- **Special-event callsigns are valid.** A base callsign may have up to 8 characters after its
  numeral (13 in all), so LY100RADIO, DA2026SKI, SP1956POZ, TM101WARD and YO1BRANCUSI are
  accepted, as is a digit-led prefix followed only by letters (the UN's 4UNR). War Machines
  rejected these (148 QSOs in one year of club logs).
- **"RR73" is not a locator.** FT8 loggers sometimes save the sign-off as GRIDSQUARE (760 QSOs in
  the same logs); `normalizeQso` treats it as missing.

## Stays in War Machines (product-specific)

`packages/game-engine/*`; `packages/shared/src/api.ts` (game API contracts); game error codes
(`GAME_NOT_OPEN`, `GAME_COMPLETED`); `LEGACY_MODES` / FT8 default and `isFt8`; `describeBands` /
`describeModes` wording (move to the kit only if Worked All wants identical wording); `logo.ts`
(review: move if generic); `live-spots`, PSKReporter activity, the board, game routes and services,
`mask-generate`, `geo-build`, `simulate`.

## Runtime rules

- `adif`, `ham`, `dxcc` are pure and run in browser, Worker and Node.
- `auth`, `http`, `imports` assume Workers APIs (`crypto.subtle`, `Request`, D1).
- `ops` runs only under `tsx` on Node ≥ 22.12 (research R2) and shells out to `wrangler`.
- `web` requires React ≥ 19 (peer dependency) and ships no CSS.
