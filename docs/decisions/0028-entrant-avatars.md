# ADR-0028: Entrant avatars: browser-made renditions, checked by structure, approved before shown

**Status:** Accepted · **Date:** 2026-12-12 · **Spec:** 027 · **Research:** 027 R1–R14

## Context

The owner wants entrants to upload a photo of themselves, with previews and basic editing, and a
default made from the last three characters of the callsign for everyone else. It must be secure.
These are the first images members upload; until now the only image was the club logo, set by an
organiser (021).

The site runs on one Worker and one D1 database on the Free plan (Principle I): 10 ms of CPU per
request, no image library, and no other storage product. A phone photo is several megabytes and
carries hidden details such as the camera, the date and often the place it was taken.

The owner decided on 2026-12-12 that an approved photo is public, like the callsign, and that every
new photo waits for an organiser's approval before anyone else sees it.

## Decision

- **Made in the browser.** The entrant's browser frames the photo on a canvas and makes two square
  renditions: 256 × 256 (at most 48,000 bytes) and 64 × 64 (at most 8,000 bytes), as WebP, or JPEG
  where the browser can't encode WebP. Drawing to a canvas keeps only the pixels, so hidden details
  never leave the device.
- **Checked by structure on the server.** A new radio-kit module, `@sdarc/radio-kit/image`
  (`inspectRaster`), walks the whole PNG, JPEG or WebP container and refuses anything but a single
  still picture: metadata (EXIF, XMP, text chunks, comments), animation, extended WebP, unknown
  chunks or segments, and bytes after the end. The Worker also requires the exact dimensions and
  byte limits. The same check runs again whenever a stored picture is served.
- **Stored in D1.** Table `avatars` holds at most one waiting and one approved photo per entrant,
  as BLOBs; `avatar_notices` tells an entrant why an organiser rejected or removed one. Replaced,
  withdrawn, rejected and removed photos are deleted, not hidden.
- **Approved before shown.** Organisers approve or reject a waiting photo by its id, in one guarded
  batch, so a photo replaced after they looked at it can't be approved by mistake. They can remove
  an approved photo. Every action is audited with a hash of the picture, never the picture.
- **Served from the site, cached by version.** Approved photos are served at
  `/api/v1/avatars/:callsign?v=<version>&size=` with the API's strict headers (`default-src
  'none'`, `nosniff`), the checked type and a site-chosen file name. The version is the approved
  row's id; views carry it per entrant from one join, and a change bumps the entrant's contests'
  public versions, the mechanism already used when who is visible changes. Waiting photos are
  served only to their entrant and organisers, never cached.
- **Badge drawn by the page.** The default is a `<span>` with the three characters in one of eight
  theme colours chosen by a hash of the base callsign, tested for AA contrast in both themes.

## Consequences

- No new dependency, no CSP change (previews are canvases, not `blob:` images) and no new storage
  product.
- A first view of a leaderboard where everyone has a photo costs one request per photo (about 3 KB
  each); later views cost nothing until a photo changes.
- radio-kit gains a release (0.5.0); War Machines can adopt the same check, and the logo check
  could move to it later.
- Organisers have a new queue to look after; the organiser page and the status report show how many
  photos are waiting.

## Alternatives considered

- **Resizing on the server**: doesn't fit 10 ms of CPU without an image library.
- **Magic-byte checks only** (as the logo): would let EXIF and trailing payloads through.
- **R2 or KV storage**: not allowed (Principle I).
- **Showing photos at once with removal afterwards**: the owner chose approval first.
