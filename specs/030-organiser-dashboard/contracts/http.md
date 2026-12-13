# HTTP contract: Organiser Activity

All endpoints are under `/api/v1/` and errors use the site's stable error shape.

Every endpoint calls `requireOrganiser`, so anyone else, signed out included, gets the same 404 as
an unknown address (024, FR-001, SC-004). Responses are `Cache-Control: no-store`. Each GET is one
D1 batch and does no scoring. The row budgets are in [data-model.md](../data-model.md).

## `GET /organiser/activity`

```text
200 {
  season: { kind: 'open' | 'recent', endedAt?: iso, schemes: [{ id, title, status }] },
  quietDays: number,
  headline: {
    takingPart, uploaded7, uploaded30, enteredNeverUploaded, newMembersThisMonth,
    thisWeek: { week, uploads, accepted }, lastWeek: { week, uploads, accepted }   // overall ('*')
  },
  weeks: [{ week, uploads, uploaders, accepted, removed, hand }],                    // overall, the season's weeks
  schemes: [{ id, title, entrants, uploaded, neverUploaded, uploads30, accepted30, trend: number[] }],
  usage: { today: { rowsWritten, stopAt, resetsAt: iso }, days: [{ day, rowsWritten, paused: boolean }] }
}
```

## `GET /organiser/activity/members`

```text
200 {
  quietDays,
  schemes: [{ id, title }],
  members: [{
    callsign, aliases: string[], schemes: string[],
    status: 'active' | 'quiet' | 'never' | 'unregistered',
    lastUploadAt: iso | null, uploads: number, enteredAt?: iso, lastSource?: string
  }]
}
```

`unregistered` rows carry only `callsign` and `status`. Suspended and deleted accounts are left
out.

## `GET /organiser/activity/schemes/:id`

The scheme's figures (as in `schemes[]` above), plus
`weeks: [{ week, uploads, uploaders, accepted, removed, hand, improved }]`. Returns 404 for an
unknown or draft scheme.

## `GET /organiser/activity/schemes/:id/nearly`

```text
200 {
  kind: 'sets' | 'none',
  items: [{ callsign, target: string /* "All counties" | "Full card" */, needed: 1 | 2, missing: [{ label, flag? }] }]
}
```

`none` comes with an empty `items` when the scheme has no whole-set bonus and no bingo card
(research R10). At most 20 items are returned, those needing fewest first, then by callsign.

## `POST /organiser/activity/members.csv`

Body `{ status?: string[], scheme?: string, reason?: string }`, the filter on screen.

The request goes through the organiser guard: same origin, rate limit and write allowance. It
returns `200 text/csv; charset=utf-8` with `Content-Disposition: attachment; filename="members-<date>.csv"`.

- Columns: `callsign,aliases,schemes,last_upload,uploads,status`.
- Cells are quoted. A cell starting with `=`, `+`, `-` or `@` gets a leading `'`, so a spreadsheet
  won't run it as a formula.
- The audit row `organiser.activity_download` is written in the same request (FR-003).

## `POST /organiser/activity/settings`

Body `{ quietDays: 7..365, reason: string }`. Same origin, rate limit and a reason. Writes the
setting and the audit row `settings.activity_quiet_days`, then returns `200 { quietDays }`.
Returns 400 `VALIDATION_FAILED` when the number is out of range.

## Changes to existing endpoints

None. The upload routes (`/imports/:id/batches`, the hand-entry route) and `finishContest` gain
statements (research R3, R10a), but their responses don't change.
