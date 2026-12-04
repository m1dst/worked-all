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
| D7 | The kit claims the import row before preparing a batch | concurrent first batches no longer risk a foreign-key failure | listed only (a fix) |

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
