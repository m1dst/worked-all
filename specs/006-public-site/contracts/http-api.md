# Contract: HTTP API (006)

Under `/api/v1`, with 004's conventions. Public endpoints need no session, carry
`Cache-Control: public, max-age=30`, and return only public data (FR-014, SC-005). They're
served from `public_cache` when the version matches (research R2).

## Home and contests

**`GET /home`**
```json
{
  "contests": [{ "id": "wae-2027", "title": "…", "status": "open", "opensAt": null, "uploadsCloseAt": "…",
                 "entrants": 41, "top": [{ "rank": 1, "callsign": "G4OED", "total": 54 }] }],
  "activity": [{ "contest": "wae-2027", "callsign": "G4OED", "label": "Andorra · 6m · Voice", "on": "2027-03-04" }]
}
```
- Contests: `published`, `open`, or `closed` while taking uploads.
- `top`: the main board's first 5.
- `activity`: the latest 10 across contests.

**`GET /contests/:id`** (Overview)
- **Returns**: title, status, dates, who can enter (004's rule sentence), visible boards
  `{ id, title, entrants }`, the entrant count and `version`.
- **Errors**: drafts and unknown contests give `NOT_FOUND`.

**`GET /contests/:id/rules`**
- **Returns**: the engine's `RulesView` (002 `renderRules`), cached by rules hash.

**`GET /contests/:id/changelog`**
- **Returns**: `[{ at, kind, text }]`, newest first, at most 100.

**`GET /contests/:id/activity`**
- **Returns**: the latest 50 activity lines (active, non-deleted entrants on a visible board).

## Leaderboards

**`GET /contests/:id/boards/:board`**
```json
{
  "board": { "id": "overall", "title": "…", "breakdown": [{ "key": "band:20m", "label": "20m" }] },
  "version": 17,
  "snapshotWeek": "2027-W10",
  "rows": [{ "rank": 1, "callsign": "G4OED", "group": "SWINDON", "total": 54, "breakdown": { "band:20m": 12 },
             "movement": { "kind": "up", "by": 2 } }]
}
```
- `movement.kind` is one of `up`, `down`, `same` or `new`; it's absent when there's no snapshot.
- All rows are returned (≤ 200); search and sort happen in the browser.
- Hidden boards give `NOT_FOUND`.

## Entrants

**`GET /contests/:id/entrants/:callsign`** (public)
```json
{
  "callsign": "G4OED", "group": "SWINDON",
  "boards": [{ "id": "overall", "title": "…", "rank": 2, "total": 54, "breakdown": { … } }],
  "grid": {
    "dims": [{ "key": "band", "values": ["160m", "80m", "…"] }],
    "entities": [{ "id": "DL", "label": "Germany", "worked": ["20m", "40m"] }],
    "validSetSize": 73, "workedCount": 41, "listable": true
  },
  "map": { "kind": "country" | "grid4" | "grid2" | "grid6" | null, "points": [{ "id": "DL", "lat": 51.0, "lon": 10.0, "worked": true }] }
}
```
- `entities` lists every listable entity, worked or not; for unbounded sets, worked ones only.
- **Errors**: an entrant without an active entry, or a deleted account, gives `NOT_FOUND` ("Not
  entered in this contest").

**`GET /contests/:id/me/next`** (session)
- **Returns**: `{ "items": [{ "label": "Andorra · 6m", "holders": 12 }] }`, at most 20.

## Hall of Fame

**`GET /hall-of-fame`**
- **Returns**: `{ "years": [{ "year": 2027, "schemes": [ … ] }] }`.
- Each scheme is `{ kind: "site", id, title, status, winners? }` or
  `{ kind: "archive", id, title, winners: [{ table, callsigns }] }`.

**`GET /hall-of-fame/:id`** (archived scheme)
- **Returns**: title, year, dates, note, `sourceUrl`, and the tables with columns and rows exactly
  as stored.

## Errors

004's error envelope. No new codes.
