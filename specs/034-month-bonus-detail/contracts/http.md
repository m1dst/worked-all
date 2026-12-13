# HTTP contract: period detail

Both changes are additive under `/api/v1/`. Clients that ignore the new fields are unaffected.

## `GET /api/v1/contests/{id}/leaderboards/{board}` (live and final)

Added only when the board has a segment and the contest scores points per contact:

```jsonc
{
  "board": {
    "id": "jan", "title": "January", "breakdown": [],
    "bonuses": { "kind": "listed", "items": [
      { "times": 3, "label": "Friday at five", "when": "on Fridays, 17:00–17:59" },
      { "times": 2, "label": "Nine o’clock", "when": "at 09:00" }
    ] }
    // or { "kind": "none" }  or  { "kind": "secret", "revealsAt": "2027-12-01T00:00:00Z" }
  },
  "rows": [
    {
      "rank": 1, "callsign": "M0IEP", "total": 99,
      "detail": {
        "contacts": 347,
        "bonuses": { "2": 12, "3": 3 },          // omitted for kind none or secret
        "best": { "call": "AT3WWA", "points": 99, "times": 3, "label": "Friday at five" }
        // for secret: { "call": "AT3WWA", "points": 99 }
      }
    }
  ]
}
```

- A row whose stored detail is NULL has no `detail` field.
- `label` has the period's name removed from its start when it repeats the board's period ("January:
  Friday at five" → "Friday at five"), as on the rules page's month table.
- Final boards read the detail of the revision shown.

## `GET /api/v1/contests/{id}/results/{board}`

The same `board.bonuses` and `rows[].detail` fields, from `result_rows` of the revision shown.

## Cache

`PUBLIC_VIEWS_FORMAT` is bumped. The existing version keys already change on score writes, on
reveals (the revealed-scope count) and on new revisions. The backfill bumps the contest's scores
version.

## Statement counts

They are unchanged for both views: the new column is read in the existing `SELECT`.
