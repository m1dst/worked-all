# Data model: radio-kit release readiness

No database table, column or row changes in any repository. The entities below are files and
in-memory values.

## Kit pin

What a product's `package.json` and `package-lock.json` say about `@sdarc/radio-kit`.

| Field | Source | Rule |
|---|---|---|
| `spec` | `dependencies["@sdarc/radio-kit"]` | `<git source>#vX.Y.Z` passes; `file:` is pending (local) or refused (strict); anything else refused |
| `lockSpec` | lock `packages[""].dependencies[name]` | equals `spec` |
| `resolved` | lock `packages["node_modules/<name>"].resolved` | ends `#<40 hex>` for a tag |
| `version` | the same lock entry's `version` | equals the tag's `X.Y.Z` |
| `copies` | every lock key ending `node_modules/<name>` | exactly 1 |

States: `released` (pass) · `pending` (folder link, local mode: pass with a note) · `refused` (one
problem line each).

## Product identity (existing, `radio-kit/src/auth/identity.ts`)

Distinguishing values checked for clashes: `productId`, `keyPrefix`, `cryptoDomain`,
`sessionCookie`, `manifestDir`, `backup.extension`, `backup.cryptoDomain`, `backup.magic`. A clash
is an exact string match between two identities. Similar values (`WM`, `WA`) don't clash.

## Installation record (existing, `.wm/installation.json` and `.wa/installation.json`)

| Field | Change | Rule |
|---|---|---|
| `product` | **new, optional** | a `productId`. Written by setup from 018. If present, it must equal the running product's id |
| (folder) | unchanged | a record without `product` belongs to the product whose `manifestDir` holds it |

Existing records stay valid with no rewrite (the next setup or deploy may add `product` when it
writes the record anyway).

## Database owner

| Field | Source | Rule |
|---|---|---|
| `firstMigration` | product configuration | War Machines `0001_initial.sql`, Worked All `0001_refdata.sql` |
| first applied | `SELECT name FROM d1_migrations ORDER BY id LIMIT 1` | none (new database, or no `d1_migrations` table) or `firstMigration` passes; anything else is refused before migrations or deploy |

## Allowed adapter (no-duplicates scan)

| Field | Rule |
|---|---|
| `path` | repository-relative product file |
| `name` | optional function name; without it the whole file is allowed |
| `reason` | required, one line |

## Duplicate finding

`{ kind: 'file' | 'function', productPath, kitPath, name? }`. One per match, printed as
`productPath[#name] duplicates kitPath[#name]`.

## Forkability finding

The kit's portability `Finding` (`path`, `line`, `rule`, redacted `excerpt`).
