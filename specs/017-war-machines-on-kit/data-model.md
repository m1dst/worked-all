# Data model: War Machines on radio-kit

**No stored data changes.**
- no migration in War Machines, the kit or Worked All;
- every War Machines table, column and index stays as it is;
- the import columns keep their names (`replace_games_json`, `affected_games_json`). Only the wire
  names change ([contracts/import-api.md](contracts/import-api.md)).

The entities below are configuration and test artefacts.

## War Machines product identity (frozen)

The kit's `WAR_MACHINES_IDENTITY` (`radio-kit/src/auth/identities.ts`). Stage 2 adds
`WarMachines/apps/worker/src/identity.ts`, which must equal it (a War Machines test checks this):

| Field | Value | Used by |
|---|---|---|
| key prefix | `WM` | access keys (`WM-…`) |
| crypto domain | `war-machines` | verifiers for keys, recovery codes and sessions |
| session cookie | `__Host-wm_session` | sessions |
| salt root | `war-machines` | client address hashing |
| local folder | `.wm` | installation record |
| web storage prefix | `wm.` | remembered key `wm.rememberedKey.v1` |
| backup | extension `.wmbak`; magic passed to the kit: `WMBAK2` | backups (D3) |

**Rule:** none of the fields that verify credentials (prefix, domain, cookie, salt root) may change.
The kit's `compat.test.ts` golden file proves them.

## War Machines auth policy

The values War Machines passes to `createAuth`, taken from its current `guards.ts` `LIMITS`:

| Setting | Value |
|---|---|
| registrations | 10 an hour |
| failed sign-ins | 10 per 15 minutes per callsign; 30 per 15 minutes per address |
| recoveries | 10 an hour |
| registration rule, Turnstile actions, callsign rule | as today |
| audit | War Machines' `auditStatement`, as the policy's `audit` |

Kept in War Machines, outside the policy: imports, 300 an hour per player.

## War Machines import store

War Machines' implementation of the kit's `ImportStore` (research R6):
- **`prepare`:**
  - normalise each record;
  - resolve its station;
  - apply the FT8 and month-window rules;
  - for a replace, check that every scope is an open month id (1–3).
- **`countExisting`:** the duplicate count.
- **`applyStatements`:** the QSO insert, and the game recompute.
- **`finaliseReplaceStatements`:** the replace removals.

Limits: 500 records per batch, 40 batches, at most 3 scopes.

## Characterisation snapshot

The JSON files listed in [contracts/characterisation.md](contracts/characterisation.md). Each has
three parts:
- its input, a fixture path or a seed;
- the War Machines commit it was captured from (`048f1ea`);
- the outputs.

They are never edited by hand. A change means recapturing from War Machines' code, which needs a
reason in the War Machines spec.

## Accepted difference

One row of [contracts/differences.md](contracts/differences.md):
- an id;
- what differs;
- its effect on War Machines;
- the decision and its source;
- for D1 and D2, the exact inputs whose kit output is expected to differ.

## Stage

| Stage | Contents | Revert |
|---|---|---|
| 0 | snapshots, and the War Machines spec and ADR draft | additive |
| 1 | log reading, and the PRNG | after reverting 2 and 3 |
| 2 | HTTP, auth, imports, and web plumbing | after reverting 3 |
| 3 | the tools | alone |

**State:**
- every stage starts with War Machines' full checks green;
- every stage ends with them green again, and with the snapshots matching apart from the accepted
  differences.
