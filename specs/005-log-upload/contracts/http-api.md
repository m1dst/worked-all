# Contract: HTTP API (005)

All endpoints are under `/api/v1`, and conventions are as in 004 (error envelope, origin checks,
signed-in sessions, security headers). Every endpoint below needs a signed-in **active** entrant
(suspended entrants get `ACCOUNT_SUSPENDED`), except where it says otherwise.

## Preview data

**`GET /scoring/bootstrap`** returns, for every contest open to the entrant, what the preview needs:

```json
{
  "contests": [{
    "id": "wae-2027", "title": "Worked All Europe 2027", "rules": { … }, "rulesHash": "…",
    "versions": { "country": "2027-01-15", "lists": { "members": "members@12" } },
    "entry": { "status": "active" | "incomplete" | "withdrawn" | null, "eligible": true, "declarationsNeeded": ["power"] },
    "context": { /* engine EntrantContext */ },
    "winners": [{ "board": "overall", "key": "DL|20m|CW", "qsoAt": 1798000000, "fingerprint": "…", "call": "DL1ABC", "points": 1, "dims": { … } }],
    "scores": { "overall": 412 },
    "uploadsCloseAt": "…"
  }],
  "limits": { "recordsPerBatch": 125, "maxBatches": 800 },
  "uploadsOpen": true
}
```

- `uploadsOpen` is false when the day's write allowance is used up, with `resumesAt`.
- `winners` are the entrant's own full credits (engine `CandidateCredit`), so the preview can
  reduce the score after an upload exactly as the server will (SC-003).

**`GET /refdata/country/:version`** returns the compiled country table (JSON).
- `Cache-Control: public, max-age=31536000, immutable`.
- Public, because the data is public.

**`GET /refdata/lists/:name/:revision`** returns a list snapshot (`ListSnapshot`).
- Signed-in entrants only (003 FR-019).
- Immutable cache, private.

## Uploading (radio-kit `imports` protocol, Worked All scopes)

**`POST /imports`** sends one batch.
- **Request:**
  - `importToken`: `[A-Za-z0-9-]{8,64}`;
  - `batchIndex` and `batchCount` (≤ 800);
  - `mode`: `merge` or `replace`;
  - `replaceContests`: contest ids, ≤ 20, only with `replace`;
  - `source`: ≤ 120 characters;
  - `records`: ≤ 125 radio-kit `QsoInput` objects (R4's fallback, applied after the T049 bench), plus `custom?: { <contest>: { <field>: value } }`.
- **Body limit:** 128 KB.
- **Response:**
  `{ import: ImportStatus, batch: { index, accepted, duplicate, rejected, alreadyReceived }, rejections: [{ index, code }] (≤ 200), contests: [{ id, newCredits, entered?: true, held?: "incomplete" | "not-eligible", rule? }] }`.
- **Errors:**
  - `IMPORT_CONFLICT` (the same token with a different `batchCount`, `mode` or scope);
  - `VALIDATION_FAILED`;
  - `RATE_LIMITED` (1,000 batches an hour per entrant);
  - `QUOTA_EXCEEDED` (the daily allowance, with `details.resumesAt`);
  - `ACCOUNT_SUSPENDED`.

**`GET /imports/:id`** returns `ImportStatus` (including `batchesReceived`), for resuming.

**`GET /me/imports`** returns the last 25 imports, newest first (FR-024).

**`POST /imports/:id/finish`** finishes an import.
- **Request:** `{ contest?: id }`.
- **Effect:**
  - Allowed once the import is `completed`.
  - Reduces the entrant's scores for one contest per call (the next pending contest when none is
    given).
  - In replace mode it starts a rebuild job instead.
- **Response:**
  `{ contest: { id, score: { <board>: total }, newCredits, job?: { id } }, pending: [ids] }`.
- It is idempotent.

**`GET /scoring/held/:contest`** returns `{ contest, fingerprints }`: the entrant's contacts
counting in that contest (not excluded). The upload page fetches it only in replace mode, to show
"N contacts from your earlier uploads will be removed".

## Rebuild steps

**`POST /scoring-jobs/:id/step`** runs one step of the entrant's own job.
- **Response:** `{ status, contactsDone, contactsTotal, score? }`.
- The browser loops until `status` is `done`.
- Anyone else's job returns `NOT_FOUND`.

## Contacts

**`GET /contests/:id/me/contacts?cursor=&filter=counted|not-counted`** returns pages of 100.
- **Response:** `{ contacts: [{ fingerprint, workedCall, qsoAt, band, mode, explanations: [Explanation] }], next }` (FR-025).

**`POST /contacts`** adds a single hand-entered contact.
- **Request:** `{ record: QsoInput, custom? }`.
- **Effect:** handled as a one-record import with source `hand`. The response is as for a batch
  plus finish.

**`POST /contacts/:fingerprint/custom`** sets custom values.
- **Request:** `{ contest, values: { field: value } }`.
- **Effect:** values are validated against the contest's list, and a rebuild job is created.
- **Response:** `{ job: { id } }`.

## New error codes

| Code | Status |
|---|---|
| `OUTSIDE_OPEN_CONTESTS` | 400, per record in rejections |
| `IMPORT_NOT_COMPLETE` | 409 (finish before all batches) |
| `JOB_RUNNING` | 409, informative |

`IMPORT_CONFLICT` and `QUOTA_EXCEEDED` are kit codes.
