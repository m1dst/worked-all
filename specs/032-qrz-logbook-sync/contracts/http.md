# Contract: HTTP endpoints (`/api/v1/me/qrz/*`)

These rules apply to every endpoint below:

- Each one needs a signed-in session.
- Every POST runs `assertSameOrigin`, then `requireSession`, then `consumeLimit`. Changes and removals
  are POSTs too, as elsewhere on the site (the site's API client sends only GET and POST).
- Bodies are JSON and at most 4 KiB, except `/records`, which may be up to 64 KiB.
- No response ever contains a key, a sealed key or a key hash.

New `LIMITS` in `identity.ts`:

| Name | Limit |
|---|---|
| `qrzRelay` | 120 / hour / member |
| `qrzLink` | 20 / day / member |
| `qrzPullNow` | 6 / hour / member |

New error codes:

| Code | Status | When |
|---|---|---|
| `QRZ_LINK_LIMIT` | 409 | already one link per callsign held |
| `QRZ_KEY_LINKED` | 409 | the same key is already linked by any member |
| `QRZ_REFUSED` | 422 | QRZ refused the key or there is no subscription |
| `QRZ_UNAVAILABLE` | 502 | QRZ down, limited or timed out |
| `QRZ_UNREADABLE` | 502 | the reply couldn't be read |
| `QRZ_SITE_KEYS_OFF` | 409 | `QRZ_KEY_SECRET` not set, so "on the site" is unavailable |

## GET /me/qrz

Response:

```json
{
  "siteKeys": true,
  "callsigns": [{"callsign": "M1ABC", "kind": "registered"}, {"callsign": "G9XYZ", "kind": "alias"}],
  "links": [{
    "id": 7,
    "callsign": "M1ABC",
    "storage": "site",
    "keyTail": "3F9A",
    "maxLogid": 4012,
    "firstFrom": "2026-01-01",
    "lastPullAt": 0,
    "lastOutcome": "ok",
    "lastAdded": 12,
    "lastChanged": 1,
    "paused": null,
    "nextDueAt": 0,
    "pulling": false
  }],
  "pulls": [{"at": 0, "callsign": "M1ABC", "trigger": "daily", "added": 12, "changed": 1, "removed": 0, "outcome": "ok"}]
}
```

`pulls` lists the last 10 audit entries for this member's links.

`keyTail` is null for device links: the page shows the tail from the browser's copy of the key
(FR-003). `maxLogid` is the highest QRZ log id the site holds for the link (from `qrz_records`). A
device with no saved position starts from it, not from the schemes' start (US1-3).

## POST /me/qrz/links

Request: `{callsign, key, storage: 'device'|'site'}`.

The server:

1. validates the request;
2. checks the callsign is held by the member and has no link;
3. hashes the key and checks it is unique;
4. makes one QRZ call, `FETCH MAX:1,TYPE:LOGIDS`, to prove the key works. A refusal gives
   `QRZ_REFUSED` and nothing is stored;
5. inserts the row. A site key is sealed and gets a random `next_due_at` and `check_due_at`;
6. audits `qrz.link.add`.

Response: `201 {link}`.

## POST /me/qrz/links/:id (change)

Request: `{storage?, key?, callsign?}`. This one endpoint covers:

- switching between device and site (a key is needed to switch to site, since device keys aren't
  held);
- re-entering a refused key, which clears `paused`;
- moving the link to another of the member's callsigns that has no link, which clears
  `paused='alias'`.

It is audited.

## POST /me/qrz/links/:id/remove

Deletes the link and its `qrz_records` rows. It is audited. Contacts already recorded stay, as
uploads do when a file is forgotten.

## POST /me/qrz/fetch (the relay, device links)

Request: `{linkId, key, options: {max?, afterLogid?, modSince?, between?, logidsOnly?}}`.

The server:

1. checks that `hash(key)` equals the link's `key_hash` and that the link is the member's and is a
   device link;
2. builds `OPTION` with the kit grammar;
3. makes exactly one fetch.

Responses:

- `200 {kind:'records', adif, count} | {kind:'logids', ids} | {kind:'empty'}`;
- otherwise one of the QRZ_* errors.

A refusal also sets `last_outcome='refused'` on the link. A refusal or any other QRZ error is
also audited as `qrz.pull` with `{link, trigger: 'button', outcome}` (FR-017). Nothing else is
stored.

## POST /me/qrz/links/:id/records (device links)

Called at the end of every device pull, even one that found nothing new (`pairs: []`) or sent
nothing, so each pull is audited once with its outcome (FR-017). A pull that fails at QRZ is
audited by the relay instead.

Request:

```json
{"importId": "…", "pairs": [{"logid": 1, "fingerprint": "…"}], "removed": [2, 3], "lastLogid": 4012, "added": 10}
```

- At most 500 pairs and 500 removed logids per call.
- Each fingerprint must belong to the member's contacts.
- The server links the pairs, excludes old fingerprints, removes the rows for removed logids and
  excludes their contacts (research R7).
- It queues an entrant re-score when anything was excluded, and audits `qrz.pull`.

Response: `{linked, excluded, removed}`.

As built: when `importId` names one of the member's imports, the server sets its source to
`qrz:<callsign>`. The import protocol drops the colon from the browser's `qrz:CALL`, and without
it the contacts that import brought wouldn't count as QRZ's when their records later change or go.
The browser also sends as `removed` any pulled record whose log id the site holds but which is no
longer one of the member's contacts (edited to another station, say).

## POST /me/qrz/links/:id/pull (site links, "Pull now")

Sets `next_due_at = now` and, if CPU allows, processes the first page inline. It never pulls
inline while `uploadsOpen` is false or no scheme is open for uploads; then it only sets the due
time, and the job waits as usual (FR-014).

Response: `202 {pulling: true, added?}`.

- `QRZ_SITE_KEYS_OFF` for a device link.
- A paused link gives `409 WRONG_STATE`.

## GET /me/qrz/links/:id/logids?after=n (device links, deletion check)

Response: `{ids: number[], next: number|null}`. The ids are the QRZ log ids the site holds for the
link, from `after` upwards, ascending, 1,000 per page. The browser compares them with QRZ's
`TYPE:LOGIDS` list and sends the missing ones as `removed` to `/records`.

## GET /me/qrz/links/:id/held?logids=1,2,… (device links, the preview's edit count)

Added in T044 (US4-5). Response: `{pairs: [logid, fingerprint][]}`, the fingerprints the site
holds for up to 250 of the link's log ids, ascending. The upload page compares them with the pulled
records' fingerprints and shows "N contacts changed on QRZ since the last pull." in the preview.
More than 250 ids, or anything but whole numbers, gives `400 VALIDATION_FAILED`.
