# Quickstart: validating radio-kit Shared Foundations

How to prove each user story. Commands assume the three repositories are checked out side by side
(`radio-kit/`, `WarMachines/`, `WorkedAll/`) and Node ≥ 22.12.

## Prerequisites

- Owner has authorised creating `m1dst/radio-kit` (plan gate 1).
- A current `cty.dat` downloaded locally (not committed): `npx tsx src/dxcc/cli.ts fetch --out .cache/cty.dat`.
- For the parity check: .NET SDK and a local SdarcFunctions checkout.

## US1: shared log handling (v0.1)

```bash
cd radio-kit && npm ci && npm test -- adif ham            # kit unit tests
cd ../WarMachines && git switch -c 011-adopt-radio-kit-v0.1
# package.json: "@sdarc/radio-kit": "github:m1dst/radio-kit#v0.1.0"; remove packages/adif-parser and the moved shared modules
npm install && npm run ci:local
```

**Expected**: every War Machines suite passes with no test expectations edited
(`git diff --stat -- '*.test.ts' 'tests/**'` shows only import-path changes). The ADIF edge-case
fixture yields identical records, rejections and fingerprints.

## US2: country lookup (v0.1)

```bash
cd radio-kit
npm test -- dxcc                                           # grammar, lookup, WPX, compile ≡ parse
npm run bench -- dxcc                                      # workerd: load < 2 ms, 500 lookups < 1 ms
npm run parity -- --cty .cache/cty.dat --sdarc ../SdarcFunctions   # SC-003
```

**Expected**: `DL1ABC` → Germany/EU/14/28; `F/M1DST/P` → France, WPX `F0`; `MM0XYZ/MM` →
none; version `2026-11-30` for the 2026-11-30 file. Parity report: 100% agreement on ≥ 2,000
calls outside the listed deliberate differences.

## US3: sign-in, HTTP, imports (v0.2)

```bash
cd WarMachines   # on a branch adopting v0.2.0
npm run test:integration && npm run test:e2e
```

Credential continuity check: on a local War Machines stack **before** the bump, register `G0TST`
and save the key and session cookie. Bump to v0.2.0 and restart. **Expected**: the old key signs
in, and the old cookie is still accepted by `/api/v1/auth/me`. In Worked All, a `WA-` key is rejected by
the War Machines stack and vice versa.

## US4: organiser tooling (v0.3)

```bash
cd WarMachines   # adopting v0.3.0
npm run deploy:dry-run   # output snapshot equals pre-adoption snapshot
npm run backup -- --out ../pre.wmbak     # taken BEFORE the bump, on a copy
npm run restore -- ../pre.wmbak --to-copy   # AFTER the bump
npm run doctor
```

**Expected**: identical dry-run output, a successful restore of the pre-adoption backup, and doctor
green. Running Worked All's `npm run setup -- --dry-run` in the same Cloudflare account lists only
`worked-all`-named resources.

## US5: release safety

```bash
cd WorkedAll
# temporarily set "@sdarc/radio-kit": "file:../radio-kit"
npm run check:kit-pin    # Expected: exit 1, "dependency @sdarc/radio-kit must be a vX.Y.Z tag (found file:../radio-kit)"
```

Release drill: commit a one-line fix in the kit, tag `v0.1.1`, bump both products, and both CIs
go green (SC-005).
