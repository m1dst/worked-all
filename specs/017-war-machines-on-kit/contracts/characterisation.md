# Contract: Characterisation snapshots

Captured from War Machines' current code (`048f1ea`) **before** any stage moves code (research R4,
spec FR-007). They hold synthetic inputs only (FR-017).

## Shared foundations (stage 0, compared from stage 1)

**Script:** `WarMachines/scripts/characterise-shared.ts`. Run with `npx tsx`. It writes
`scripts/test/__characterisation__/*.json`.

| File | Input | Holds |
|---|---|---|
| `adif-edge-cases.json` | `tests/fixtures/adif/edge-cases.adi` | `parseAdif` output: records, errors, header; `recordToQsoInput` for each record |
| `normalise-edge-cases.json` | the same records | for each record: `normalizeQso` (ok and its QSO, or the refusal reason); `resolveStation` for the player `G0TST` with alias `GB0TST`; `qsoFingerprint` |
| `callsigns.json` | `callsigns.txt`: 200 synthetic calls (portable, maritime, special-event, foreign-prefix, invalid, lower case, too long) | `normalizeCallsign`, `baseCallsign` and validity for each |
| `prng.json` | seeds `"a"`, `"2027-03"`, `"war-machines"` | the first 1,000 outputs of each |
| `fleet.json` | War Machines' fixture game config and seed `"2027-03"` | the drawn fleet |

**How they're compared:**
- **In the kit:** `test/fixtures/characterisation/war-machines-048f1ea/` holds copies of the first
  four files. `src/ham/war-machines-characterisation.test.ts` compares the kit's output with them
  exactly. The test names its only allowed differences, the [accepted differences](differences.md)
  D1 and D2, record by record (input and expected kit output), so any other difference fails.
- **In War Machines:** `scripts/test/characterisation.test.ts` runs the same comparison through
  `@war-machines/shared` and `game-engine` after stage 1. So the re-exports are proven, not only the
  kit.

## Organiser tools (stage 0, compared from stage 3)

**Test:** `WarMachines/scripts/test/characterise-ops.test.ts`. It records, for a fixed fake account
and installation (War Machines' existing fakes):
- `deploy --dry-run` output, with build ids and times masked;
- the generated `wrangler.jsonc`;
- the shape of the installation record (keys and value types).

The backup header is **not** recorded: the backup layout changes (accepted difference D3). Instead,
from stage 3:
- a backup taken with the changed tools restores under War Machines' identity;
- a Worked All backup is refused;
- a file starting `WMBAK1\n` (the old layout) is refused, as not a War Machines backup.

## Sign-in (already in the kit)

`radio-kit/src/auth/__golden__/war-machines.json` was captured at `048f1ea`. `compat.test.ts`
already proves the kit's verifiers, cookies and key formats equal War Machines'. Stage 2 adds
nothing here. War Machines' own `apps/worker/test/auth.test.ts` must pass unchanged.
