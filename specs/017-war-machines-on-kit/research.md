# Research: War Machines on radio-kit

Sources:
- a read-only survey of War Machines (`048f1ea`) against radio-kit (`8e5e1aa`), 2026-12-04;
- 001's plan and tasks (`specs/001-radio-kit-foundations/`);
- War Machines' constitution 1.2.0, its ADRs 0001–0019 and its specs 001–010.

## R1. How War Machines depends on the kit

**Decision:** `"@sdarc/radio-kit": "file:../radio-kit"` in War Machines' root `package.json`,
exactly as Worked All does. Each Vite and Vitest config that bundles kit source allows the sibling
folder (`server.fs.allow`), as Worked All's `vitest.config.ts` does. Pointing at the tagged release
(`github:m1dst/radio-kit#v0.1.0` with a token) is an owner step (spec FR-013).

**Rationale:** the kit is private and untagged. A file link is what Worked All already uses, and its
CI rule (`check:kit-link`) already accepts it until a tag exists.

**Alternatives:** `npm link`, which is fragile on Windows and invisible in `package.json`; a
vendored copy, which is exactly the duplication this feature removes.

**Consequence:** War Machines' hosted CI can't install a file link to a private sibling. Its checks
run locally (`npm run ci:local`) until the owner releases the kit. The branch isn't pushed, so
GitHub CI never sees it.

## R2. Keep War Machines' import paths, or rewrite them?

**Decision:** `@war-machines/shared` stays as a package. Its moved modules (`callsign`, `bands`,
`time`, `locator`, `hash` and the generic part of `qso`) are deleted. Its `index.ts` re-exports
those names from `@sdarc/radio-kit/ham`, beside its own game-only code:
- `api.ts`;
- `logo.ts`;
- `isFt8`, `LEGACY_MODES`, `isModeAllowed`, `isBandAllowed`, `describeBands`, `describeModes`.

The other packages are handled differently:
- `@war-machines/adif-parser` is deleted. Its four callers import `@sdarc/radio-kit/adif`.
- `game-engine/src/prng.ts` is deleted. Its `index.ts` re-exports `@sdarc/radio-kit/random`.

**Rationale:** 55 files import `@war-machines/shared`, and most of them also need its game types.
A re-export is not a copy (spec SC-001), keeps those 55 files and their tests untouched (FR-010),
and lets stage 1 be reverted in one commit.

**Alternative:** rewrite every import to the kit. That means more churn and a larger diff to
review, for no change in behaviour.

## R3. The differences, and what each needs

| Difference | Owner's decision | What changes |
|---|---|---|
| Callsigns: special-event calls accepted (LY100RADIO, 4UNR; length 13) | kit's rule (club decision, 002) | none in code. The characterisation lists the affected calls as expected differences. War Machines' spec lists the effect. |
| "RR73" logged as a locator is treated as none | kit's rule (club decision, 002) | as above |
| Backup layout (`.wmbak` header) | kit's layout; old backups unsupported | War Machines passes the magic `WMBAK2` to the kit's `encryptBackup`/`decryptBackup`, as Worked All passes `WABAK1` (`scripts/admin/backup.ts`). An old file starts `WMBAK1\n`, so it is refused as "not an encrypted backup of this product", not with a confusing decryption failure. The `.wmbak` extension stays. No kit change. |
| Import protocol (`replaceGames` → `scopes`; `reason` → `code`; no `results[]`) | kit's protocol | War Machines' Worker and upload page (R6) |
| Error hints for `QUOTA_EXCEEDED`, `PAYLOAD_TOO_LARGE` | kit's generic wording | War Machines stops overriding them |
| `ImportStatus` field names (`scopes`, `affectedScopes`) | follows the import protocol decision | the upload page reads the kit's names |
| `newImportToken` prefix (`imp-`) | not material: the token is opaque | none; listed for the owner in the War Machines spec |

**Not differences:** the bands, time, locator, hash and ADIF readers, and the random generator, are
identical apart from comments. The kit's ADIF `ignoreBOM: false` is the decoder default. The auth
verifiers are pinned to War Machines' `048f1ea` in the kit's golden file, which is War Machines'
current HEAD.

**Rule for anything found later** (spec FR-006): keep War Machines' behaviour, and stop to ask the
owner.

## R4. Characterisation before anything moves

**Decision:** before stage 1, add `WarMachines/scripts/characterise-shared.ts`. On War Machines'
current code it writes JSON snapshots of:
- for `tests/fixtures/adif/edge-cases.adi` and a list of 200 synthetic callsigns:
  - every parsed record;
  - `normalizeQso` output and refusal reasons;
  - `resolveStation` decisions;
  - fingerprints;
- the PRNG's first 1,000 outputs for three seeds, and a fleet drawn from a fixed seed.

Commit the snapshots to War Machines (`scripts/test/__characterisation__/`), and copy the ADIF and
callsign ones into the kit (`test/fixtures/characterisation/war-machines-048f1ea/`).

A kit test compares the kit's output with them. The only differences it may find are the
callsigns and locators of R3's two accepted rules, and those are named in the test.

Before stage 3, `WarMachines/scripts/test/characterise-ops.test.ts` snapshots, for fixed inputs:
- the `deploy --dry-run` output;
- the generated `wrangler.jsonc`;
- the shape of the installation record (`.wm/installation.json`).

The backup header is left out because of R3.

**Rationale:** this is 001 T017 and T074. It captures facts from the code, never from memory (spec
edge case), and works with synthetic inputs only (FR-017).

## R5. HTTP and auth (stage 2)

**Decision:**

*Routing and errors*
- Request routing goes through `createApiHandler({ prefix: '/api/v1', router, testClockHeader:
  'X-WM-Test-Now' })`, which replaces War Machines' own handling in `index.ts`.
- Game codes `GAME_NOT_OPEN` and `GAME_COMPLETED` (409) are defined with `defineErrorCodes` in
  `packages/shared/src/errors.ts`.
- `ApiError` becomes the kit's `HttpError`/`fail`, and `json()` becomes `jsonResponse()`.

*Auth*
- Auth comes from `createAuth(WAR_MACHINES_IDENTITY, policy)`. The policy carries War Machines'
  `LIMITS`, registration rule, Turnstile actions, callsign rule and audit builder.
- The route wiring stays in `routes/auth.ts`, a short file.
- `LIMITS.importPerPlayer` (300 an hour) stays in War Machines, beside the import route.
- Sessions, keys and recovery verify unchanged. The kit's `compat.test.ts` already pins golden
  verifiers from `048f1ea`. War Machines' `apps/worker/test/auth.test.ts` runs unchanged as the
  regression check.

*Web*
- `lib/api.ts` becomes `createApiClient({ prefix, hints })`.
- `lib/remembered-key.ts` becomes `rememberedKey(WAR_MACHINES_IDENTITY)`, with the same storage key,
  `wm.rememberedKey.v1`.
- `lib/router.tsx` moves to the kit's router.
- `KeyDialog` and `RememberKey` move to the kit's components, given a `store` and a `download`.
- War Machines' styles stay its own: the kit's components are unstyled and take class names.

**Rationale:** this is 001 T071, using the pieces Worked All 004–005 already built and tested
against War Machines' identity.

## R6. Uploads on the kit's import protocol (stage 2)

**Decision:**

*Worker*
- The Worker's `POST /imports` becomes the kit's `handleImportBatch` with a War Machines
  `ImportStore`:
  - **`prepare`:** normalise, resolve the station and check the month window. Scope ids must be
    month ids (`isMonthId`), at most 3. An invalid scope refuses the batch with
    `VALIDATION_FAILED`, as `replaceGames` does today.
  - **`countExisting`:** the existing duplicate count.
  - **`applyStatements`:** the QSO insert, plus the game recompute statements War Machines builds
    today (`recomputePlayer`, `ensureGame`).
  - **`finaliseReplaceStatements`:** the replace removals.
- `GET /imports/:id` and `GET /me/imports` return the kit's `ImportStatus`.
- The batch size stays War Machines' 500, and 40 batches.

*Upload page*
- The page sends through the kit's `sendImport`.
- After the last batch, it reads each affected game's new score from the existing
  `GET /api/v1/me/games/:id`, for the ids in `ImportStatus.affectedScopes`.
- It then shows the same "Results" panel as today. The page needs no new endpoint.

*Version and records*
- The API stays `/api/v1`. War Machines isn't in production, its own page is the only caller, and
  both ship in one deploy.
- **ADR-0020** (War Machines) records this, superseding ADR-0011's wire format. The protocol's
  semantics are unchanged: idempotent batches, and replace applied at the end.
- `specs/003-.../contracts/import-api.md` gains a note pointing to the new contract
  (`WarMachines/specs/011-adopt-radio-kit/contracts/import-api.md`).

**Alternative:** keep War Machines' wire names with an adapter. The owner declined this
(spec Clarifications).

**Concurrency gain:** the kit claims the import row before preparing a batch. That fixes War
Machines' possible foreign-key failure on concurrent first batches (survey).

## R7. Organiser tools (stage 3)

**Decision:** the kit's `ops` is a set of building blocks, not a configured program. 001's
planned `OpsProductConfig` was never built, and Worked All's own scripts call the blocks directly.
So War Machines keeps its scripts and their flow (prompts, provisioning, messages), and swaps its
helper libraries for the kit's blocks:
- **The blocks used:**
  - `wranglerRunner`;
  - the Cloudflare calls (`whoami`, `listD1`, `findD1`, `ensureD1`, `secretNames`,
    `deployWorker`);
  - `openD1`;
  - `dumpDatabase`, `encryptBackup`, `decryptBackup` and `restoreBackup`, with magic `WMBAK2`;
  - `dropOrder`;
  - `renderWranglerConfig`;
  - `resolveBase` and `changedFiles`;
  - `runSmoke` and `waitForVersion`;
  - `productVersion` and `buildId`;
  - the checks `migrationProblems`, `scanFiles` with `KIT_RULES` plus War Machines' rules, and
    `rollbackNoteProblems`.
- **Product settings:** War Machines' own values (`WAR_MACHINES_IDENTITY`, `migrations/`,
  `wrangler.jsonc.example`, `.wm/installation.json`) are passed as arguments. Its smoke checks
  (`pollVersion`, `printSmoke`) become `SmokeCheck`s it supplies.
- **Replaced helpers:**
  - `scripts/lib/{wrangler,cloudflare,git,smoke,manifest,backup-crypto,d1}.ts` go.
  - `lib/d1.ts` (SQL over `wrangler d1 execute`) becomes the kit's `openD1`, with bound parameters
    and its `local` and `remote` modes. Its nine callers move with it.
  - `restore.ts`'s hard-coded drop order becomes the kit's `dropOrder(db)`.
- **What stays:** `args`, `cli`, `prompt`, `provision`, `qso-sources` and `geo` are War Machines' own.
- **Checks:** the characterisation snapshots of R4 must be unchanged. The backup round trip (back
  up, then restore) is tested under War Machines' identity. A Worked All backup is refused.

**Rationale:** this is 001 T079–T082. It moves last because it touches live deployment tooling,
which 001 and the spec both require.

## R8. Stages and rollback

| Stage | War Machines commit(s) | Revert gives |
|---|---|---|
| 0 | characterisation snapshots, and the War Machines spec `011-adopt-radio-kit` | (nothing to revert: additive) |
| 1 | kit dependency; `adif`, `ham` and `random` | War Machines' own parser, normaliser and PRNG |
| 2 | `http`, `auth` and `imports`; web `api`, `router`, `remembered-key`, `KeyDialog` and `sendImport` | War Machines' own Worker plumbing and wire format |
| 3 | `ops` and the scripts | War Machines' own tools |

Each stage is reverted with `git revert` of its commits. No stage changes a migration or stored
data:
- the import tables and columns are unchanged;
- the protocol's field names are on the wire only, and `replace_games_json` keeps its name.

Stage 1 can be reverted alone. Reverting stage 1 while stage 2 is in place isn't supported, because
stage 2 builds on it. "Each stage revertible alone" (FR-011) is read as: the latest stage first,
in order. This is stated in War Machines' spec.

## R9. Kit changes

Expected local kit commits (FR-015):
- The War Machines characterisation fixtures and their kit test (R4).
- Possibly a note in the kit's `identities.ts`: the `backup.magic` there (`WMBAK1\n`, 7 characters)
  describes War Machines' old layout. The kit's layout takes a 6-character magic that the product
  passes (`WMBAK2`, as Worked All passes `WABAK1`). This is documentation only.
- Anything stages 2–3 find missing. Each item is either a setting that doesn't change Worked All,
  or a difference put to the owner.

After each kit commit:
- the kit's tests pass;
- Worked All's tests that touch the kit pass;
- Worked All's full gate passes once, at the end.

## R10. Records in Worked All

- **001 tasks:** T017, T026–T028, T054, T071, T074–T082 are marked with what 017 did. T059, T073,
  T083/T084 (the tags and PRs) and T090 stay open as owner steps.
- **Traceability:** a 017 section in `docs/TRACEABILITY.md`.
- **Worked All code:** no change, unless a kit change requires one.
