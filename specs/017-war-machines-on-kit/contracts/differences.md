# Contract: Differences between the kit and War Machines

Spec FR-006: every difference is put to the owner. Until the owner decides, War Machines' behaviour
is kept. This list is copied into War Machines' spec (`011-adopt-radio-kit`) with each one's effect.

| ID | Difference | Effect on War Machines | Decision |
|---|---|---|---|
| D1 | Callsigns: the kit accepts special-event calls with longer suffixes (base-call pattern; segments up to 13; length up to 13), e.g. LY100RADIO, 4UNR | contacts with such stations, refused today as `INVALID_CALL`, count as shots from the switch onwards | **accepted** (club decision 2026-12-01, Worked All 002) |
| D2 | A logged locator of `RR73` is treated as none | War Machines aims shots by the worked station's locator. `RR73` (an FT8 sign-off logged as a grid by mistake) is a far-north Pacific square, off every War Machines board, so it never hit anything. With the kit, the contact counts as having no locator instead of an off-board one: the player's explanation for it changes, but no score does. For two records of the same contact, a real locator already beat `RR73` (replay C-4), so that is unchanged too. | **accepted** (club decision 2026-12-01) |
| D3 | Backup file layout: the kit's 6-byte magic header (War Machines passes `WMBAK2`) replaces `WMBAK1\n` with a JSON header | backups taken before the switch can't be restored with the changed tools; take a fresh backup straight after the switch | **accepted** (owner, 2026-12-04: War Machines isn't in production) |
| D4 | Import wire format: `scopes`, `{ index, code }`, `ImportStatus` names, no per-game `results[]` | the upload page and its tests change; players see the same results, fetched after the upload | **accepted** (owner, 2026-12-04) |
| D5 | Error hints for `QUOTA_EXCEEDED` and `PAYLOAD_TOO_LARGE`: the kit's generic wording | two messages are slightly less specific | **accepted** (owner, 2026-12-04) |
| D6 | The import token prefix: `imp-` from the kit's `newImportToken` | none: the token is opaque, and the rule (8–64 characters) is unchanged | listed only (no behaviour change) |
| D7 | The kit claims the import row before preparing a batch, and counts a batch only in the request that recorded it | concurrent first batches no longer risk a foreign-key failure or a double count | listed only (a fix) |
| D8 | Upload records may carry the kit's optional fields (`potaRef`, `sotaRef`, `wwffRef`, `satName`, `propMode`, `myGrid` and the like, each at most 32 characters); War Machines refused any unknown key as `MALFORMED_RECORD` | War Machines' page never sends them and the server stores only its fixed columns, so only a hand-made request changes: it is accepted, the extra fields ignored. In effect since stage 1 | **accepted** (owner, 2026-12-04; found in stage 2) |
| D9 | The kit's wording for `IMPORT_CONFLICT` ("This upload token was used for a different upload. Start the upload again.") and the batch-field `VALIDATION_FAILED` messages (token, batch count, index, mode, scopes, records) | codes and statuses unchanged; the page builds valid batches, so the validation messages are rarely seen | **accepted** (owner, 2026-12-04; found in stage 2) |
| D10 | A sign-in with another product's key (`WA-…`) is still refused as `INVALID_CREDENTIALS`, now with `details: { wrongProduct: true }` | status, code and message unchanged; War Machines' page ignores the details | **accepted** (owner, 2026-12-04; found in stage 2) |
| D11 | The kit's access-key dialog: "Save it now: you need it…" (was "Save it now - you need it…"); "a lost key needs the organiser's help" (was "…needs organiser recovery"); focus moves into the dialog on open and back to the opener on close | two phrases change; keyboard users land in the dialog (an accessibility improvement) | **accepted** (owner, 2026-12-04; found in stage 2) |
| D12 | The kit's upload sender retries a failed batch after 2, 4 and 8 s (War Machines: 1, 2 and 4 s) and shows no "Connection problem - retrying" notice | slightly longer waits; no retry notice; batch progress still shown | **accepted** (owner, 2026-12-04; found in stage 2) |
| D13 | Backup naming `wm-<env>-<database>-<time>` (was `wm-<installation>-<env>-<time>`); the kit's manifest (`war-machines-backup/2`: `product`, `productVersion`, `kitVersion`, plaintext `sha256`/`sizeBytes`) with row counts for every table | scripts that select backups by name need the new pattern | **accepted** (owner, 2026-12-04; found in stage 3) |
| D14 | A restore refuses a backup made by a newer version (migrations this one lacks) and applies later migrations itself | no half-restored database; no deploy needed just to migrate after a restore | **accepted** (owner, 2026-12-04; found in stage 3) |
| D15 | The rendered Wrangler config takes only a 32-hex Cloudflare account id | a mistyped id fails when the config is rendered; the ops snapshot with an account was recaptured with a 32-hex id shown as `{{ACCOUNT_ID}}` | **accepted** (owner, 2026-12-04; found in stage 3) |
| D16 | A restore requires the manifest next to the backup (War Machines restored without one); `--json` prints the kit's restore report | a backup copied without its manifest can't be restored; `--json` consumers see the kit's fields | **accepted** (owner, 2026-12-04; found in stage 3) |
| D17 | The kit's Cloudflare error wording ("<step> failed (wrangler exit N)"); the build id falls back to `local-<minute>` without git or when `WM_BUILD_ID` isn't a hex commit (was `nogit`, or `WM_BUILD_ID`'s first 7 characters as given) | War Machines still classifies the errors as `WRANGLER_FAILED`/`NOT_AUTHENTICATED`, same exit code; CI build ids unchanged | **accepted** (owner, 2026-12-04; found in stage 3) |
| D18 | The kit's rollback-note rule: a "Rollback: …" line or a Rollback heading at any level counts; the section ends at any heading; new message wording | more lenient; War Machines' test updated for the wording | **accepted** (owner, 2026-12-04; found in stage 3) |
| D19 | The kit's portability rules (rule names; any workers.dev host including one-label and `http://`; example/your-/my- hosts allowed; `github_pat_` tokens; `__NAME__` placeholders ignored) and migration rules (with a base, the destructive rule checks only added migrations; two messages reworded) | stricter on hosts and tokens; War Machines' repository passes; its test updated for the rule names | **accepted** (owner, 2026-12-04; found in stage 3) |

**Not differences** (survey 2026-12-04):
- band, time and locator rules, hashing and fingerprints;
- ADIF parsing (`ignoreBOM: false` is the decoder's default);
- the PRNG;
- the router;
- the remembered-key storage key (`wm.rememberedKey.v1`);
- sendImport's retries;
- auth verifiers, cookies and the key format;
- same-origin checks.

**Rule:** a difference found during implementation is added here as D8 onwards, marked **open**.
Implementation of that part stops until the owner decides.
