# ADR-0035: QRZ logbook sync: two places for a key, a relay, a budgeted daily pull

**Status:** Accepted · **Date:** 2026-12-13 · **Spec:** 032 · **Research:** 032 R1–R10

## Context

Members want their contacts to arrive from their QRZ.com logbook instead of exporting and uploading
an ADIF file. QRZ's Logbook API reads a logbook with one key per logbook. That key also writes and
deletes, there is no read-only or per-app key, and other logging programs share it, so the site must
treat it like a password. Fetching needs a paid QRZ subscription.

These constraints shape the choice:

- the Free plan: 10 ms of CPU per invocation, 50 subrequests, the D1 daily limits;
- Principle I (heavy work such as ADIF parsing in the browser or local tooling, never unbounded in
  the Worker);
- Principle VII: least data, nothing secret in logs;
- QRZ answers no cross-origin requests from a browser (to be confirmed, research R2).

## Decision

- **The member chooses where each key lives** (FR-002).
  - **On this device only:** the browser keeps the key. A thin relay, `POST /api/v1/me/qrz/fetch`,
    makes exactly one FETCH per call with options built by radio-kit's closed grammar, so it can't
    write. The browser parses, previews and sends contacts through the unchanged import protocol
    (005).
  - **On the site, pulled daily:** the key is sealed with AES-256-GCM under the Worker secret
    `QRZ_KEY_SECRET` (HKDF-derived, AAD binds it to its row). Without the secret, only device keys
    are offered.
- **A salted hash spots duplicates.** Every key, kept or not, is known by
  `sha256(qrz-key-hash ∥ IP_HASH_SALT ∥ key)`, unique across the site. The relay checks it on every
  call, so a device link can't be used with someone else's key. A device link stores no tail
  (FR-003).
- **A budgeted job pulls daily.** The `qrz` job runs after `scoring` in the five-minute runner.
  - Each stored key has its own random daily time, and a random weekly time for the deletion check.
  - A run fetches at most two pages at once, then parses and stores pages until 6 ms of CPU are
    used.
  - Positions live on the link's row. Replies are never kept: an unprocessed one is fetched again.
- **Bounded ADIF parsing in the Worker** is the justified exception to Principle I. One page is at
  most 125 records (an upload batch), and `npm run bench` gates it at 8 ms cold. The parser is
  radio-kit's, so pulled contacts equal uploaded ones (FR-008).
- **Edits and deletions are set aside, as "replace" does** (R7). A record changed on QRZ replaces
  its contact. If the fingerprint moved, the old contact goes into `contact_exclusions` unless
  something else still sends it. Deleted records are found by comparing `TYPE:LOGIDS` with
  `qrz_records`. Each case queues an entrant re-score of the schemes still open for uploads;
  published results never change.
- **A record with no station callsign counts under the link's callsign** (R8); otherwise station
  matching is exactly the upload's.
- **The generic parts live in radio-kit v0.9.0**: the client (`./qrz`) and `sealSecret` /
  `openSecret` (`./auth`).

## Consequences

- Members with several callsigns add one key per callsign they hold, or one key for a shared logbook.
- The owner sets one more optional secret. Rotation re-seals every key (`npm run admin -- qrz
  rotate-secret`).
- QRZ's API details come from published clients until checked with a real key. A difference is a
  radio-kit patch release.
- Each stored pulled contact costs one extra row (`qrz_records`), counted in FREE_TIER_BUDGET.md.
- Rollback: deploy the earlier Worker; the new tables are ignored. Removing them is documented in
  migration 0022.
