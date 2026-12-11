# Data Model: Unofficial Fun Awards and Certificates (026)

Migration `migrations/0013_fun_awards.sql`.

## fun_award_settings (new)

There is one row per contest. A contest with no row has fun awards off.

| Column | Type | Rules |
|---|---|---|
| contest_id | TEXT PK | REFERENCES contests (id) |
| enabled | INTEGER NOT NULL | CHECK (enabled IN (0, 1)) |
| left_out_json | TEXT NOT NULL DEFAULT '[]' | a JSON array of kind ids from the closed list (R3); validated in code |
| set_by | TEXT NOT NULL | `organiser:<name>` |
| set_at | INTEGER NOT NULL | Unix seconds (UTC), as the other tables |
| reason | TEXT NOT NULL | CHECK (length(reason) BETWEEN 1 AND 500) |

- **Written by:** only `results fun`, and only while the contest isn't final. Each write also
  writes an audit row, `results.fun`.

## fun_award_results (new)

There is one row per winner per kind per revision. A joint win is several rows with the same
`kind`.

| Column | Type | Rules |
|---|---|---|
| contest_id | TEXT NOT NULL | |
| revision | INTEGER NOT NULL | same range as result_revisions (1–10) |
| kind | TEXT NOT NULL | one of the 17 kind ids |
| seq | INTEGER NOT NULL | 0, 1, … for joint winners, ordered by callsign |
| player_id | INTEGER NOT NULL | |
| callsign | TEXT NOT NULL | the entrant's callsign at finalisation |
| measure | REAL NOT NULL | the compared value (R4) |
| figure | TEXT NOT NULL | CHECK (length(figure) BETWEEN 1 AND 120); the card's line, fixed at finalisation |
| joint | INTEGER NOT NULL | CHECK (joint IN (0, 1)) |
| PK | (contest_id, revision, kind, seq) | WITHOUT ROWID |

- **Written:** in `writeRevision` alongside `result_rows`, and invisible until the revision's
  `result_revisions` row is published (007 R7).
- **Never updated:** a correction writes a new revision's rows.
- **Leftovers:** cleared with the same delete-before-write as the other revision tables.

## certificates (rebuilt)

The table is unchanged except for the CHECK, which becomes
`kind IN ('award', 'participation', 'fun')`.

- **A fun certificate's columns:** `kind = 'fun'`, `award_id` is the kind id and `place` is 1.
- **Carried references:** `certKey` (player, kind, award id, place) carries a reference across a
  correction when the winner is unchanged, as for official awards.
- **When the content changes:** if the figure changes but the winner doesn't, the reference is
  still carried. The certificate shows the current revision's figure, and the verification page
  shows which revision it belongs to. This matches the official certificates, where the score
  isn't part of the key.

The migration recreates the table:
- creates `certificates_new` with the new CHECK;
- runs `INSERT … SELECT`;
- drops the old table and renames the new one;
- recreates `certificates_entrant`.

This is the pattern of `0010_organisers.sql`.

## Fun award kinds (code, not stored)

The kinds are a closed list in the engine (`packages/rules-engine/src/fun/kinds.ts`). For each kind:
- `id`;
- `label` ("THE GRINDER", …);
- `lowerWins` (only the Sniper);
- `needs`: the data rule (R3);
- `figure(measure, detail)`.

Their order is the spec's table order, which is also the order on the Results tab and in the
print-all document.

## Preview (not stored)

`FunPreview` holds `{ enabled, leftOut, kinds: FunKindResult[] }`.

`FunKindResult` holds:
- `kind`;
- either `given: true`, `winners: {playerId, callsign, measure, figure}[]` and
  `runnersUp: {callsign, measure}[]`;
- or `given: false` and a `reason`.

## Lifecycle

```text
judging ──results fun on──▶ settings row (audited)
judging ──results fun (preview)──▶ FunPreview (no writes)
judging ──results finalise──▶ revision 1: result_rows, award_results, fun_award_results, certificates (award, participation, fun)
final ──results correct──▶ revision n: the same, recomputed; superseded certificates marked
final ──results fun on|off──▶ refused
```
