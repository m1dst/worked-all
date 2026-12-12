# Feature Specification: Entrant Avatars

**Feature Branch**: `027-entrant-avatars`

**Created**: 2026-12-12

**Status**: Draft

**Input**: User description: "I'd like users to upload avatars of themselves. If they don't supply one, we should default one using the last 3 chars of their callsign. Include previews, basic editing and ensure it is secure."

## Background

Entrants are known on the site by their callsign alone: the header, the entrant page, the
leaderboards and the results all show callsigns as text. The owner wants each entrant to have a
picture: a photo of themselves if they choose to give one, and otherwise a generated badge made from
the last three characters of their callsign (M0ABC → "ABC"), so every entrant has an avatar from
the start.

The site already accepts one image: the club logo (021), set by an organiser. It is stored by the
site itself, checked by its content rather than its name, and served from the site's own address.
Avatars are the first images that members upload, so they carry more risk: anyone with an account
can upload one, and a photo can carry hidden details (such as where it was taken). The site's
principles also apply: no extra paid or optional service, no request to an outside service when a
page loads, the smallest amount of personal data, and every change audited.

## Clarifications

### Session 2026-12-12

- Q: Who can see an entrant's uploaded photo? → A: Everyone, including visitors who aren't signed
  in, wherever the entrant's avatar appears (like the callsign itself).
- Q: Does a newly saved photo show at once? → A: No: an organiser approves it first. Until then the
  entrant's current avatar (their badge, or their previously approved photo) keeps showing.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Every entrant has a callsign avatar (Priority: P1)

Without doing anything, every entrant has an avatar: a round badge showing the last three
characters of their callsign, in a colour chosen from the site's theme by the callsign, so the same
entrant always gets the same badge and neighbours in a list usually differ.

**Why this priority**: It gives every entrant an avatar from day one, including entrants who never
upload a photo and accounts made by an organiser's import (025) that nobody has claimed yet. It is
also what the site falls back to whenever a photo can't be shown.

**Independent Test**: with no photos uploaded, open the entrant page, a leaderboard and the
signed-in header for a few synthetic callsigns, and check each shows its badge with the right three
characters and readable contrast.

**Acceptance Scenarios**:

1. **Given** an entrant M0ABC with no photo, **When** their entrant page is shown, **Then** their
   avatar is a badge reading "ABC".
2. **Given** an entrant whose callsign has a prefix or suffix (EA8/M0ABC, M0ABC/P), **When** their
   avatar is shown, **Then** it uses the last three characters of the base callsign ("ABC").
3. **Given** the same callsign on two different pages or visits, **When** its badge is shown,
   **Then** it has the same characters and colour each time.
4. **Given** the light or the dark theme, **When** a badge is shown, **Then** its characters meet
   WCAG AA contrast against the badge colour.
5. **Given** a badge, **When** a screen reader reaches it, **Then** it isn't read out twice next to
   the callsign (it is decorative where the callsign is already shown in text).

---

### User Story 2 - Upload a photo with a preview (Priority: P1)

A signed-in entrant opens their account page, chooses a photo from their device (or takes one on a
phone), and sees a preview of it as their avatar at the sizes the site uses (large on the entrant
page, small in a leaderboard row) before saving. They save it, and it waits for an organiser's approval; their
account page shows it as waiting. Once approved, their avatar changes to the photo across the site.
Cancelling leaves everything as it was.

**Why this priority**: This is the feature the owner asked for.

**Independent Test**: sign in as a synthetic entrant, choose a test photo, check the previews, save,
and check the account page shows it waiting while the public pages still show the badge; approve it
as an organiser and check the entrant page and a leaderboard show the photo. Repeat and cancel, and
check nothing changed.

**Acceptance Scenarios**:

1. **Given** a signed-in entrant, **When** they choose a photo, **Then** they see it in the avatar's
   round frame at the large and small sizes, on the current theme, before anything is saved.
2. **Given** a preview, **When** they save, **Then** the photo waits for approval: their account page
   shows it marked as waiting, and every other page keeps showing their current avatar.
3. **Given** a waiting photo, **When** an organiser approves it, **Then** it is the entrant's avatar
   on every page that shows it, the next time each page loads.
4. **Given** a preview, **When** they cancel, **Then** their avatar is unchanged and nothing is
   stored.
5. **Given** a file that isn't a supported image, is too large, or can't be read, **When** they
   choose it, **Then** they see a plain message saying why, and nothing is stored.
6. **Given** a slow connection, **When** the photo is being saved, **Then** they see that it is in
   progress, and they can't save twice by accident.

---

### User Story 3 - Basic editing before saving (Priority: P1)

Before saving, the entrant can frame the photo: drag it to move it, zoom in and out, and turn it a
quarter turn at a time, seeing the preview update as they go. A reset puts it back as it first
appeared. The same controls work with a keyboard and on a touch screen.

**Why this priority**: Most photos aren't square or centred on the face; without framing, many
avatars would show the wrong part of the photo. The owner asked for basic editing.

**Independent Test**: choose a wide test photo, zoom in, move it, turn it once, and save; check the
saved avatar shows the framed part the right way up. Repeat using only the keyboard.

**Acceptance Scenarios**:

1. **Given** a photo in the editor, **When** the entrant drags it, zooms or turns it, **Then** the
   preview shows exactly what will be saved.
2. **Given** a photo taken on a phone held sideways, **When** it is opened, **Then** it appears the
   right way up before any turning.
3. **Given** the editor, **When** the entrant uses only the keyboard, **Then** they can move, zoom,
   turn, reset, save and cancel, with each control labelled and its focus visible.
4. **Given** any zoom or position, **When** the entrant saves, **Then** the avatar's frame is always
   filled (no empty corners or stretched picture).

---

### User Story 4 - Change or remove my photo (Priority: P2)

An entrant can replace their photo with another (which waits for approval like the first, while the
approved one keeps showing), withdraw a photo still waiting, or remove their photo, after which their
callsign badge shows again.

**Why this priority**: People change their minds; removing a photo must be as easy as adding one.

**Independent Test**: as a synthetic entrant with a photo, remove it and check the badge shows on
the entrant page; upload another and check it replaces the first.

**Acceptance Scenarios**:

1. **Given** an entrant with a photo, **When** they remove it, **Then** it is deleted from the site
   (not just hidden) and their badge shows from then on.
2. **Given** an entrant with an approved photo, **When** they save a new one, **Then** the approved
   one keeps showing until the new one is approved, and is then deleted.
3. **Given** a photo waiting for approval, **When** the entrant saves another or withdraws it,
   **Then** the waiting one is deleted; at most one photo waits per entrant.
4. **Given** an entrant with no approved photo, **When** they withdraw their waiting one, **Then**
   their badge keeps showing, as it did while the photo waited.
5. **Given** a page showing an entrant's old photo, **When** it is reloaded after a change, **Then**
   it shows the current avatar, not a stored old copy.

---

### User Story 5 - Organisers approve, reject or remove photos (Priority: P1)

Organisers see the photos waiting for approval, each with the entrant's callsign and when it was
sent. They approve it, or reject it with a reason. They can also remove an entrant's approved photo
later, with a reason. The entrant sees the outcome on their account page; every decision is in the
audit trail.

**Why this priority**: With approval required, no photo can show without this. It also gives the
club a way to deal with a photo that turns out to be unsuitable after approval.

**Independent Test**: as a synthetic entrant, save a photo; as an organiser, see it waiting, reject
it with a reason, and check the entrant's account page shows the reason and the public pages still
show the badge; save again, approve it, and check it shows; then remove it with a reason and check
the badge returns and all three decisions are in the audit trail.

**Acceptance Scenarios**:

1. **Given** photos waiting, **When** an organiser opens the organiser pages, **Then** they see how many
   are waiting and can open each one large enough to judge, with the callsign and the time sent.
2. **Given** a waiting photo, **When** an organiser approves it, **Then** it becomes the entrant's
   avatar and replaces any earlier approved photo, which is deleted.
3. **Given** a waiting photo, **When** an organiser rejects it with a reason, **Then** it is deleted,
   the entrant's current avatar stays, and the entrant sees on their account page that it was
   rejected and why.
4. **Given** an approved photo, **When** an organiser removes it with a reason, **Then** it is
   deleted, the badge shows, and the entrant sees on their account page that it was removed and why.
5. **Given** any of these decisions, **When** it is made, **Then** the audit trail records who, when,
   whose, which decision and why.
6. **Given** someone who isn't an organiser, **When** they try to see a waiting photo that isn't
   their own, or approve, reject or remove any photo, **Then** they are refused and nothing changes.
7. **Given** a photo waiting, **When** the entrant changes it before an organiser decides, **Then**
   the organiser decides on the latest one only.

---

### Edge Cases

- **A waiting photo nobody decides on**: it stays waiting, private to the entrant and organisers, until
  an organiser decides or the entrant withdraws or replaces it.
- **Two organisers deciding on the same photo at once**: the first decision counts; the second is
  told it was already decided, and nothing changes twice.
- **A callsign shorter than three characters** after its prefix and suffix are removed: the badge
  shows the whole base callsign.
- **A photo with hidden details** (camera, date, location): none of them are stored or served; only
  the picture itself is kept.
- **A file pretending to be an image** (a renamed document, a web page, a script, a picture format
  that can carry scripts such as SVG): it is refused, whatever its name says.
- **An animated image**: only a still picture is saved (the first frame) or it is refused; an avatar
  never moves.
- **A very large photo** (for example a 20-megapixel phone photo): it can still be chosen and
  framed; what is saved is small.
- **A stored photo that no longer passes the checks** (for example after a manual database edit):
  the badge shows instead, as for the club logo (021 FR-021).
- **A suspended or deleted account**: its photo isn't shown; a deleted account's photo is removed.
- **An account recovered through an organiser** (Principle VII): the photo stays, since it belongs to
  the same entrant.
- **An imported account not yet claimed** (025): it has its badge; nobody can upload a photo for it
  until the member claims it.
- **Someone uploading over and over**: changes are limited so one account can't use up the site's
  daily allowance.
- **A browser without the features the editor needs**: the entrant sees a plain message and keeps
  their current avatar; the badge still works everywhere.
- **The image fails to load on a page**: the badge shows in its place, never a broken-image icon.

## Requirements *(mandatory)*

### Functional Requirements

**Callsign badge**

- **FR-001**: Every entrant MUST have an avatar. Without a photo, it MUST be a badge showing the last
  three characters of their base callsign (without any prefix such as "EA8/" or suffix such as
  "/P"), or the whole base callsign when it is shorter than three characters.
- **FR-002**: A badge's colour MUST be chosen from the site's theme by the callsign alone, so the same
  callsign always gets the same colour; its characters MUST meet WCAG AA contrast on both themes.
- **FR-003**: A badge MUST be drawn by the site itself, with no stored file and no request to any
  outside service.

**Uploading and editing**

- **FR-004**: A signed-in entrant MUST be able to choose a photo from their device, including taking
  one with a phone's camera, from their account page.
- **FR-005**: Before saving, the entrant MUST see a preview of the avatar exactly as it will be saved,
  in the round frame, at the large and the small size the site uses.
- **FR-006**: The editor MUST let the entrant move, zoom and turn (a quarter turn at a time) the photo,
  and reset it, with mouse, touch and keyboard. A photo MUST open the right way up, as the camera
  recorded it.
- **FR-007**: The saved avatar MUST be a square picture of a fixed size, filled edge to edge, and no
  larger than a fixed number of bytes small enough that the site's free database allowance holds an
  avatar for every entrant many times over.
- **FR-008**: Cancelling MUST leave the entrant's avatar unchanged and store nothing.

**Security**

- **FR-009**: Only the signed-in entrant MUST be able to set, change or remove their own photo
  (and an organiser to remove it, FR-016). Every change MUST pass the site's request checks
  against cross-site requests.
- **FR-010**: The site MUST accept only PNG, JPEG or WebP pictures, judged by the file's content and
  not its name or declared type, and MUST refuse anything else, including SVG and any file with
  content beyond a single still picture.
- **FR-011**: The site MUST check every saved avatar itself on arrival (type, size in bytes,
  dimensions) and refuse one that fails, whatever the browser sent; the browser's checks are for
  the entrant's convenience only.
- **FR-012**: A stored avatar MUST hold only the picture: no camera, date, location or other hidden
  details, and no text or extra data.
- **FR-013**: Avatars MUST be served from the site's own address, with the declared picture type and
  headers that stop a browser treating the file as anything else or running it as a page; an
  avatar checked on its way out that no longer passes MUST be ignored (the badge shows).
- **FR-014**: An entrant MUST NOT be able to change their photo more than a set number of times a
  day; the limit MUST be stated in the message when reached.
- **FR-015**: A stored avatar MUST be named by the site, never by the uploaded file's name, and no
  page may include anything the entrant typed as part of an image's address.

**Removal and moderation**

- **FR-016**: A saved photo MUST wait for an organiser's approval before it is shown anywhere except
  to the entrant themselves (on their account page) and to organisers. While it waits, the
  entrant's current avatar (their badge or their previously approved photo) MUST keep showing.
- **FR-016a**: At most one photo MUST wait per entrant; saving another or withdrawing it MUST delete
  the waiting one.
- **FR-016b**: Organisers MUST be able to see the photos waiting (with the callsign and when each was
  sent), approve one, or reject one with a reason. Approving MUST make it the entrant's avatar and
  delete any earlier approved photo; rejecting MUST delete it.
- **FR-016c**: An organiser MUST be able to remove any entrant's approved photo with a reason, which
  deletes it.
- **FR-016d**: The entrant MUST see on their account page whether their photo is waiting, and, after a
  rejection or a removal, that it happened and the reason, until they next save a photo or dismiss
  the notice.
- **FR-016e**: A decision on a photo that was already decided, withdrawn or replaced MUST change
  nothing and say so.
- **FR-017**: Every replaced, withdrawn, rejected or removed photo MUST be deleted from the site.
- **FR-018**: Saving, withdrawing and removing a photo, and every organiser decision, MUST be recorded
  in the audit trail with who, when, whose and, for organiser decisions, why (without the picture
  itself).
- **FR-019**: A suspended or deleted account's photo MUST NOT be shown; deleting an account MUST
  delete its photo.
- **FR-020**: An approved photo MUST be visible to everyone, including visitors who aren't signed in,
  wherever the entrant's avatar appears (FR-021). A waiting photo MUST be visible only to its
  entrant and to organisers, and MUST never be kept by a shared cache.

**Where avatars appear**

- **FR-021**: The avatar MUST appear on the entrant's page (large), beside the signed-in entrant's
  callsign in the header (small), and beside callsigns in leaderboard and results rows (small),
  always next to the callsign as text, never instead of it.
- **FR-022**: A page MUST still work and read correctly when an avatar fails to load: the badge
  shows in its place.
- **FR-023**: A change of avatar MUST show on every page the next time it loads; a browser MAY keep an
  unchanged avatar so repeat visits don't download it again.
- **FR-024**: Avatars MUST NOT appear on printed certificates (they stay as they are, 007 and 026).

**Budget**

- **FR-025**: Showing avatars on a leaderboard MUST NOT add a request to the site per row beyond the
  pictures themselves, and pages MUST stay within the site's free-plan limits
  (`docs/FREE_TIER_BUDGET.md`) with every entrant holding a photo.

### Key Entities

- **Avatar photo**: an entrant's picture: the entrant it belongs to, the picture (a small square
  still image), its state (waiting or approved), when it was sent, when and by whom it was approved,
  and its version (so a change reaches every page). Per entrant, at most one approved and at most one
  waiting.
- **Callsign badge**: not stored; derived from the entrant's base callsign each time it is shown.
- **Avatar notice**: that an organiser rejected or removed the entrant's photo, when and why, shown to
  the entrant until they next save a photo or dismiss it.
- **Audit entries**: photo saved, withdrawn or removed by the entrant; approved, rejected or removed by
  an organiser (with the reason).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every entrant, with or without a photo, shows an avatar on the entrant page, the
  header and the leaderboards, with no broken-image icon in any test.
- **SC-002**: An entrant can choose, frame and save a photo in under one minute, on a phone and on a
  desktop, using only the controls on the page.
- **SC-003**: 100% of a test set of unsafe files (renamed documents, web pages, SVG, oversized and
  malformed images, images with location data) are refused or stored without the unsafe content;
  none is ever served as anything but a picture.
- **SC-004**: No stored avatar contains camera, date or location details, checked across a test set of
  phone photos that carry them.
- **SC-005**: No entrant can change another entrant's avatar, and no one but the entrant and organisers
  can see a waiting photo, in any test; every save, decision and removal appears in the audit trail.
- **SC-008**: An organiser can review and decide on a waiting photo in under 30 seconds from the
  organiser pages.
- **SC-006**: A leaderboard of 200 entrants all with photos loads within the site's free-plan limits
  and no slower to read than today's, apart from the pictures arriving.
- **SC-007**: The editor and every avatar pass the site's accessibility checks (keyboard, labels,
  focus, AA contrast) on desktop, tablet and mobile widths.

## Assumptions

- "Users" are entrants with an account; organisers set no avatar of their own in this feature.
- The picture is framed and shrunk in the entrant's browser (the site's heavy work runs in the
  browser, Principle I); the site then checks what arrives (FR-011). Hidden details are removed by
  re-drawing the picture, which keeps only its pixels.
- The saved avatar is small (for example 256 × 256 pixels and at most a few tens of kilobytes);
  the exact figures are settled in the plan against the free-plan database allowance.
- Avatars are stored in the site's own database, like the club logo; no other storage service is
  used (Principle I).
- The badge's three characters come from the entrant's main callsign; approved alias callsigns
  (player aliases) don't get their own avatars.
- The daily change limit is a small number (for example 10 a day), settled in the plan.
- Avatars don't appear on certificates, in exported results, or anywhere outside the site's pages.
- Members aren't told about the feature by the site; the club announces it if it wishes.
