# Contract: outgoing calls to QRZ (radio-kit `./qrz`)

Items marked "verify" are confirmed against the real API before release (research R1).

## Request

```text
POST https://logbook.qrz.com/api      (or QRZ_API_URL, local development and tests only; see below)
Content-Type: application/x-www-form-urlencoded
User-Agent: WorkedAll/<version> (<club callsign>; +<origin>)     ≤ 128 chars

KEY=<key>&ACTION=FETCH&OPTION=<options>
```

The only action is `FETCH`. The kit builds `OPTION` with `buildFetchOptions(o)`, which refuses
anything outside this grammar:

| Field | Form | Rule |
|---|---|---|
| `max` | `MAX:n` | 1 ≤ n ≤ 250 |
| `afterLogid` | `AFTERLOGID:n` | n ≥ 0, integer |
| `modSince` | `MODSINCE:YYYY-MM-DD` | a valid date |
| `between` | `BETWEEN:YYYY-MM-DD+YYYY-MM-DD` | start ≤ end |
| `logidsOnly` | `TYPE:LOGIDS` | boolean |

The parts are joined with `,`, with no spaces.

## Reply decoding (`decodeReply(text)`)

The reply is split on `&` into `name=value` pairs and URL-decoded. If `ADIF` contains `&lt;`, it is
HTML-entity-decoded; otherwise it is used as it is (verify). The result is one of:

| Kind | When | Effect |
|---|---|---|
| `{kind:'records', adif, count}` | `RESULT=OK` and `ADIF` present | parsed by `parseAdif` |
| `{kind:'logids', ids: number[]}` | `RESULT=OK` and `LOGIDS` present | |
| `{kind:'empty'}` | `COUNT=0`, or `RESULT=FAIL` with a "no records" reason | nothing recorded |
| `QrzRefused` (error) | `RESULT=AUTH`, or FAIL with an invalid-key / not-subscribed reason (verify texts) | link paused |
| `QrzLimited` (error) | HTTP 429, or a FAIL reason naming a limit | retried at the next daily time |
| `QrzUnavailable` (error) | network error, HTTP ≥ 500, timeout (15 s, `AbortSignal.timeout`) | retried at the next daily time |
| `QrzUnreadable` (error) | no `RESULT`, an HTML page, or a reply over 4 MiB | plain message; the raw text is never shown or logged |

Error messages carry a class and a short code only, never the key or the reply body.

## Paging

- The next `afterLogid` is the highest `app_qrzlog_logid` in the page + 1.
- A page with fewer records than `max` ends the sequence.
- Records without an `app_qrzlog_logid` make the reply `QrzUnreadable`.

## The stand-in for local runs

The Worker reads an optional variable `QRZ_API_URL`. It is honoured only when the request comes to
a local address (`localhost` or `127.0.0.1`, as under `wrangler dev` and the e2e server). On any
other host it is ignored, so a live site always calls QRZ's documented address (FR-010). The e2e
suite serves recorded fixtures from a small stand-in server on that URL.
