# Contract: ProductIdentity values

The kit has **no defaults**. Each product passes its full identity. War Machines' values are
frozen: changing any of them locks out players or breaks backups (research R4).

| Field | War Machines (frozen) | Worked All |
|---|---|---|
| `productId` | `war-machines` | `worked-all` |
| `displayName` | `War Machines` | `Worked All` |
| `keyPrefix` | `WM` | `WA` |
| `cryptoDomain` | `war-machines` → `war-machines/access-key/v1\0`, `war-machines/recovery-code/v1\0`, `war-machines/session/v1\0` | `worked-all` |
| `sessionCookie` | `__Host-wm_session` | `__Host-wa_session` |
| `ipHashFallbackSaltRoot` | `war-machines` (→ `unsalted:${INSTALLATION_ID ?? 'war-machines'}`) | `worked-all` |
| `manifestDir` | `.wm` | `.wa` |
| `backup.extension` | `.wmbak` | `.wabak` |
| `backup.cryptoDomain` / `magic` | exactly the strings in War Machines `scripts/lib/backup-crypto.ts` at `cc0b1c7` (copied verbatim during extraction; characterisation test R11) | `worked-all/backup/v1`, `WABAK1` |
| `webStoragePrefix` | exactly the keys in War Machines `apps/web/src/lib/remembered-key.ts` and `app-state.tsx` at `cc0b1c7` | `wa:` |

## Rules

1. Two products in the same Cloudflare account MUST differ in `productId`, `keyPrefix`,
   `cryptoDomain`, `sessionCookie` and `manifestDir`. `ops/doctor` checks this against any
   other manifest it can see.
2. A key or session issued under one identity MUST fail verification under another (spec US3 AS2):
   guaranteed because `cryptoDomain` is part of every verifier input.
3. Changing a product's identity after its first deployment is a breaking change that needs a
   credential migration plan. The kit refuses to start `ops deploy` if the identity differs from
   the one recorded in the installation manifest.
