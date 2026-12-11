# Contract: `results fun` and the finalise output

The command runs through the organisers' front door: `npm run admin -- results fun …`. You can also
run `npm run results -- fun …` against local D1. It follows the conventions of the other `results`
commands:
- `--live` targets the live database and asks before writing;
- `--json` prints machine output;
- `--reason` is required for any write.

## Preview (no writes)

```text
npm run admin -- results fun <contest> [--json]
```

The text output gives the settings, then one line per kind in table order:

```text
Fun awards for scrabble-2026: on (all 17)
THE GRINDER       M0IEP              18,534 QSOs                      runner-up M0KYB (6,509)
MODE MASTER       M9VGP, M0PBZ (joint) 7 modes                        runner-up M0IEP (6)
ISLAND HOPPER     not given: no contact carries an IOTA reference
```

With `--json`, the output is the `FunPreview` object
([data-model.md](../data-model.md#preview-not-stored)).

**Exit codes**:

| Code | When |
|---|---|
| 0 | printed |
| 1 | no such contest; the contest has no entrants with scores yet |
| 2 | usage error |

## Settings (writes)

```text
npm run admin -- results fun <contest> on [--leave-out <kind>[,<kind>…]] --reason "…"
npm run admin -- results fun <contest> off --reason "…"
```

- **What it writes:** the settings row and one `results.fun` audit row
  `{ enabled, leftOut, before }`.
- **Validation:** `--leave-out` takes kind ids from the closed list. An unknown id is a usage
  error, and the message lists the valid ids.
- **Refused (exit 1):** a final contest ("Fun awards are fixed with the results; publish a
  correction to recompute them."); a contest in draft.
- **Classification:** `writes()` treats `results fun` as a write only when `on` or `off` is given,
  so a bare preview asks nothing, even with `--live`.

## `results awards` and `results finalise`

- **`results awards <contest>`:** prints the fun preview after the official award preview when fun
  awards are on.
- **`results finalise` and `results correct`:**
  - Their confirmation summary adds "{n} fun award(s), {m} fun certificate(s)".
  - Their JSON adds `funAwards` and `funCertificates` counts.
  - They store the fun awards with the revision ([data-model.md](../data-model.md)).

## Help

`scripts/admin/help.ts` lists `results fun` under the results group: the preview reads, and on or
off writes.
