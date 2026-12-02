# Contract: HTTP API (007)

Under `/api/v1`, with 004's conventions. Public endpoints need no session, carry
`Cache-Control: public, max-age=30`, are served from 006's `public_cache` by the contest version,
and return only public data (FR-025, SC-008): never a worked callsign, a contact time, a
fingerprint, a private note, or a withdrawn or deleted entrant's live data.

## Results

**`GET /contests/:id/results`** (the current revision)

```json
{
  "contest": { "id": "wae-2027", "title": "Worked All Europe 2027", "status": "final" },
  "revision": { "number": 2, "kind": "correction", "publishedAt": "2027-12-20T19:00:00Z", "note": "…" },
  "revisions": [{ "number": 1, "kind": "final", "publishedAt": "…", "note": null }],
  "awards": [{ "id": "overall", "title": "Overall winner", "board": "overall", "segment": null,
               "places": [{ "place": 1, "shared": false, "winners": [{ "callsign": "M0KYB", "score": 1077, "certificate": "7KQ2M9XR4TB1" }] },
                          { "place": 2, "shared": false, "winners": [] }] }],
  "boards": [{ "id": "overall", "title": "Overall", "segment": null, "entrants": 41 }],
  "segments": [{ "id": "p1", "title": "Period 1", "winners": [{ "award": "Period 1 winner", "callsign": "G4OED" }] }],
  "adjustments": [{ "callsign": "G4OED", "board": "overall", "kind": "points", "effect": "−10 points",
                    "reason": "Duplicate contact counted twice", "revision": 1, "undone": false }]
}
```

- **Not final**: `NOT_FOUND` with code `RESULTS_NOT_PUBLISHED` and `{ status, uploadsCloseAt }`, so
  the page can say "Uploads close on …" or "Results are being prepared".
- Empty `winners` means "Not awarded".
- `adjustments` lists the published adjustments, including undone ones. `effect` is generated text:
  "Contact disallowed", "+5 points", "Disqualified from Overall" or "Disqualified".

**`GET /contests/:id/results/revisions/:n`**: the same, for an earlier revision.

**`GET /contests/:id/results/boards/:board?revision=N`**

```json
{ "board": { "id": "overall", "title": "Overall", "breakdown": [{ "key": "VOICE", "label": "Voice" }] },
  "revision": 2,
  "rows": [{ "rank": 1, "callsign": "M0KYB", "group": "SWINDON", "total": 1077, "breakdown": { "VOICE": 400 },
             "adjustment": 0, "bonuses": [] }] }
```

- `revision` defaults to the current one. An unknown board or revision gives `NOT_FOUND`.

## Final contests in 006's endpoints

- `GET /contests/:id/boards/:board`, `/contests/:id/entrants/:callsign` (the score card), `/home`
  and `/hall-of-fame` read the current revision once a contest is final (research R8). Final boards
  have no `movement`.
- The entrant page's grid and map still come from credits, which no longer change.
- `GET /hall-of-fame`: a final site contest gets `status: "Final"` and
  `winners: [{ table: <award title>, callsigns }]`, like archived schemes.

## Certificates

**`GET /certificates/:ref`**

```json
{ "ref": "7KQ2M9XR4TB1", "kind": "award", "club": "Swindon & District ARC",
  "contest": { "id": "wae-2027", "title": "Worked All Europe 2027" },
  "callsign": "M0KYB", "award": "Overall winner", "place": 1, "score": 1077,
  "boards": null, "revision": 1, "publishedAt": "2027-12-20T19:00:00Z", "supersededIn": null }
```

- **Participation:** `kind: "participation"` has `award: null`, `place: null` and
  `boards: [{ title, rank, total }]`. It's returned only to the entrant's own session; anyone else
  gets `NOT_FOUND` (research R12).
- **Unknown ref:** `NOT_FOUND`.

**`GET /contests/:id/certificates/mine`** (session): the signed-in entrant's certificates in the
current revision, `[{ ref, kind, award, place }]`.

**`GET /verify/:ref`**

```json
{ "ref": "7KQ2M9XR4TB1", "valid": true, "kind": "award", "contest": "Worked All Europe 2027",
  "callsign": "M0KYB", "award": "Overall winner", "place": 1, "score": 1077, "revision": 1,
  "current": { "revision": 2, "same": true } }
```

- **Superseded:** `current.same: false`, with the current result for that entrant and award, or "no
  longer holds this award".
- **Unknown ref:** `{ "valid": false }` with status 200.
- **Participation:** verified with contest, callsign, score and rank, which the final table already
  shows publicly.

## Refusals added to existing endpoints (FR-003)

| Endpoint (004/005) | In judging | In final |
|---|---|---|
| Uploads and hand entry (`POST /imports`, `POST /contacts`) | Contacts aren't counted for this contest; the preview says "Uploads closed" | Same |
| Entrant entry changes (`/contests/:id/entry`) | `RESULTS_PENDING`: "Results for <title> are being prepared." | `ENTRY_CLOSED`: "<title> is final." |
| Organiser entry changes and rules amendments (CLI) | Refused, pointing to `results adjust` | Refused |
