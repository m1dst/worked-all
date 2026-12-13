# Feature Specification: Year on the Air motion and music

**Feature Branch**: `033-wrapped-motion-music`

**Created**: 2026-12-13

**Status**: Draft

**Input**: User description: "I like the wrapped. I want to add some cool animations within the
tiles and transitions between them. Plus use [the track] as some background music. It is royalty
free." Owner decisions, 2026-12-13:

- The music starts on the visitor's first tap or key press in the story, with a mute button always
  visible.
- The track is re-encoded to 96 kbps, with a fade at its end.

## Background

Year on the Air (029) is live, and the 2026 edition is published. Each member's story is a set of
cards:

- hello;
- the big number;
- their rhythm through the year;
- bands;
- modes;
- the world map;
- new for you;
- furthest;
- rarest catch;
- buddy;
- grids;
- outdoors;
- schemes;
- personality;
- the short version;
- the summary.

The club's story is shorter: the club, the club's world, the club's bands, and members.

The cards already move a little:

- a card slides in;
- numbers count up;
- the donut spins in;
- the map twinkles;
- the furthest-contact arc draws itself;
- badges pop;
- confetti falls on the schemes card.

People who ask their device for less motion get none of it.

The owner wants the story to feel more like an event:

- richer motion inside each card;
- transitions between cards that suit each one;
- a soundtrack.

The soundtrack is "Life Is Inevitable" by Cloudsystem, a royalty-free track under the Pixabay
licence. The owner has supplied it, re-encoded at 96 kbps (1.5 MB, 2 min 07 s) with a 6-second
fade-out at its end.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The cards come alive (Priority: P1)

A member opens their story. Each card plays its own short entrance:

- the big number counts up and lands with a bounce;
- the bands and modes grow from nothing to their size, one after another;
- the world map lights up place by place, sweeping from west to east (the published figures don't
  record which place was worked first);
- flags drop in one after another on the new-for-you and rarest cards;
- the furthest contact's line draws from home to the far end, and the distance counts up beside it;
- the buddy card brings the two callsigns together;
- the summary card ends the story with a finale: a burst of colour and the year's headline figures
  arriving one by one.

The entrance never hides the facts. The words are on the card from the start. A screen reader
reads them at once, and the motion finishes within a few seconds.

**Why this priority**: it is most of what the owner asked for. It makes the story worth sharing,
and it works with the sound off.

**Independent Test**: open a published story on a phone and a desktop. Step through every card.
Each card has its own entrance, which settles within 3 seconds, and the card's text is in place
before the motion ends.

**Acceptance Scenarios**:

1. **Given** a story, **When** a card appears, **Then** its drawings and figures animate in, and
   finish within 3 seconds.
2. **Given** a card's entrance is still playing, **When** the visitor moves on, **Then** the next
   card appears straight away and nothing waits for the earlier animation.
3. **Given** a device set to reduce motion, **When** any card appears, **Then** it shows in its
   final state with no movement, as in 029.
4. **Given** the last card of the member's story, **When** it appears, **Then** the finale plays
   once, and not again on going back and forward.
5. **Given** a screen reader, **When** a card appears, **Then** its full meaning is read from text,
   whatever the animation is doing.

---

### User Story 2 - Transitions between cards (Priority: P1)

Moving from one card to the next is a moment of its own. Each card has a transition that suits it:

- a zoom into the big number;
- a colour sweep in the next card's colours;
- a wipe across the map;
- a flip or slide for the lighter cards.

Going back plays the transition in reverse, so the direction always matches the visitor's move.
Tapping, swiping, clicking and the arrow keys all trigger the same transitions. The club's story
has them too.

**Why this priority**: the owner named it with the animations. It is what makes the story feel
continuous, not a slideshow.

**Independent Test**: step forward through the whole story, then back to the start. Every move has
a transition, quick enough not to slow anyone down, and going back mirrors going forward.

**Acceptance Scenarios**:

1. **Given** any card, **When** the visitor moves forward, **Then** the next card arrives with that
   card's transition, and it is over in under 0.7 seconds.
2. **Given** any card, **When** the visitor moves back, **Then** the earlier card arrives with the
   same transition reversed.
3. **Given** a transition in progress, **When** the visitor moves again, **Then** the story goes on
   to the card they asked for without queueing or skipping cards.
4. **Given** reduced motion, **When** the visitor moves, **Then** the card changes at once.
5. **Given** a keyboard, **When** a transition finishes, **Then** focus is on the new card's
   heading, as in 029.

---

### User Story 3 - A soundtrack (Priority: P2)

The story has background music. It starts on the visitor's first tap, click or key press in the
story. Browsers allow no sound before that, and the visitor's first move is usually "next".

A clearly labelled sound button is always on screen ("Sound on" or "Sound off"). It mutes and
unmutes at any time. The site remembers the choice on that device: someone who muted it last time
isn't surprised by sound next time.

The music fades in. It plays on through the last card (amended 2026-12-13: the owner asked for no
fade at the end of the story). It fades out when the visitor leaves the story, and it never cuts
off abruptly. If the story outlasts the track, the track plays again from the
start. It pauses while the browser tab is hidden. The track is fetched only when a story is
opened, so other pages never download it.

**Why this priority**: the owner wants it, but the story must work fully without it: muted
phones, office desks, screen-reader users.

**Independent Test**: open a story with sound allowed.

- Press "next": the music fades in.
- Mute and unmute it with the button.
- Reload the story: a muted choice is kept.
- Reach the last card: the music plays on.
- Load the home page: the track isn't downloaded.

**Acceptance Scenarios**:

1. **Given** a story just opened, **When** nothing has been pressed, **Then** no sound plays and
   the sound button is visible.
2. **Given** the visitor has not muted before, **When** they first tap, click or press a key in the
   story, **Then** the music fades in over about 2 seconds.
3. **Given** music playing, **When** the sound button is pressed, **Then** the music fades out
   within about half a second, and the button says how to turn it back on.
4. **Given** the visitor muted the music on an earlier visit, **When** they open a story on the
   same device, **Then** no music starts until they press the sound button.
5. **Given** music playing, **When** the last card appears, **Then** the music carries on
   playing; **When** the visitor leaves the story, **Then** it fades out over about a second.
6. **Given** music playing, **When** the tab is hidden, **Then** the music pauses, and it carries
   on when the tab is shown again.
7. **Given** any page that isn't a story, **When** it loads, **Then** the track isn't requested.
8. **Given** the track fails to load, **When** the story is used, **Then** everything else works,
   and the sound button says the music isn't available.

---

### User Story 4 - Credit for the music (Priority: P3)

The Help page's Year on the Air section credits the track by name and artist, with its licence.
That is good practice, even though the licence doesn't require it.

**Why this priority**: small, but owed to the artist.

**Independent Test**: open Help; the Year on the Air section names "Life Is Inevitable" by
Cloudsystem and the Pixabay licence.

**Acceptance Scenarios**:

1. **Given** the Help page, **When** a visitor reads the Year on the Air section, **Then** the
   music's title, artist and licence are given.

---

### Edge Cases

- **A very short story** (a member with few cards): the transitions and finale still play. The
  music plays on through the last card.
- **Jumping straight to the end** (the End key, or pressing Next quickly): no transition or
  entrance queues up. The finale plays once on the last card.
- **The phone's silent switch or zero volume**: no sound is heard. The button still shows the
  site's own sound setting, and nothing breaks.
- **Reduced motion**: there is no movement at all, but music behaves as for everyone else. Reduced
  motion is a request about movement, not sound, and the mute choice covers sound.
- **A slow connection**: the story starts without waiting for the track. The music begins when
  the track arrives, if the visitor still has sound on.
- **Swiping on a phone**: a swipe moves one card, with the transition in the swipe's direction.
- **The share picture**: unchanged. It is a still picture made by the browser (029). Animation and
  music play no part in it.
- **Opening the story from a link preview, or with a "private" or unknown link**: no music, because
  there is no story to play it over.
- **Two tabs with stories**: each plays only while its own tab is visible, so the two never play
  over each other.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every card in the member's and the club's story MUST have an entrance animation of
  its own. Its figures and drawings come alive: counting, growing, lighting up, dropping in or
  drawing.
- **FR-002**: Card entrances MUST finish within 3 seconds and MUST NOT delay or hide the card's
  text. The text is present, and read by screen readers, from the moment the card appears.
- **FR-003**: The member's story MUST end with a finale on its last card. It plays once per
  visit.
- **FR-004**: Moving between cards MUST play a transition chosen to suit the card arriving. Moving
  back MUST play it reversed. Each transition MUST be over in under 0.7 seconds.
- **FR-005**: A move made while a transition or entrance is playing MUST take effect at once.
  Motion never queues, and no card is skipped or shown twice.
- **FR-006**: With reduced motion asked for, the story MUST show no entrance, transition or finale
  motion. Cards appear in their final state, as in 029.
- **FR-007**: The story MUST NOT advance on its own. It moves on only when the visitor asks:
  a move, or pressing Play, as in 029 (029 FR-012).
- **FR-008**: Background music MUST start only on the visitor's first tap, click or key press
  within the story, and only if they haven't muted it on this device. It MUST fade in.
- **FR-009**: When the installation has a soundtrack, a sound button MUST be visible on the story
  at all times. With no soundtrack set, there is no music and no button. The button mutes and unmutes the
  music, can be used with a keyboard, says its state in words, and has an accessible name. This
  meets WCAG 1.4.2 (Audio Control).
- **FR-010**: The mute choice MUST be remembered on the device for later stories, and MUST NOT be
  sent to the site.
- **FR-011**: The music MUST play on through the last card (amended 2026-12-13, owner). It MUST
  fade out, and never cut off, when:
  - the visitor leaves the story;
  - the visitor mutes it.

  It MUST pause while the tab is hidden. If the story outlasts the track, it MUST play again from
  the start.
- **FR-012**: The track MUST be served by the site itself, at most 2 MB, and MUST be fetched only
  when a story is opened, never with other pages.
- **FR-012a**: The soundtrack MUST be installation data, not part of the open-source code. The
  organiser sets it, replaces it or removes it with an audited command, giving the file, the title,
  the artist and the licence. The track's licence doesn't allow handing out the file on its own,
  and other clubs may choose other music.
- **FR-013**: If the track can't be loaded or played, the story MUST work fully, and the sound
  button MUST say the music isn't available.
- **FR-014**: The share picture (029 FR-014) MUST be unchanged.
- **FR-015**: When a soundtrack is set, the Help page MUST credit the music's title, artist and
  licence, as the organiser gave them.
- **FR-016**: Everything MUST keep the site's rules:
  - colours from the site's own palette, meeting AA contrast;
  - no styles written into the page;
  - nothing loaded from another site;
  - the main page bundle stays within its limit.

### Key Entities

- **Soundtrack**: at most one per installation, set by the organiser: one audio file for every
  story, with its title, artist and licence for the credit.
- **Sound setting**: the visitor's on or off choice, kept on their own device only.
- **Card motion**: for each kind of card, its entrance and its transition (forward and reversed).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every card in both stories has an entrance and a transition. Stepping through both
  stories forward and back shows no card without one.
- **SC-002**: Transitions are over in under 0.7 seconds and entrances in under 3 seconds. A
  visitor stepping through the whole story as fast as they can is never kept waiting.
- **SC-003**: With reduced motion asked for, nothing moves (checked on every card).
- **SC-004**: No sound plays before the visitor's first interaction. The sound button can be
  reached and used by keyboard on every card, and the accessibility checks pass on every card.
- **SC-005**: Pages other than a story never download the track. A story's added download is the
  track (at most 1.6 MB), plus at most 15 KB more for the story's own code and styles.
- **SC-006**: On a mid-range phone, the motion looks smooth, with no visible stutter.
- **SC-007**: The share picture is identical, byte for byte, to before this feature for the same
  card and data.

## Assumptions

- **Reduced motion and music.** Visitors who ask for reduced motion still get music on their first
  interaction, like everyone else, because reduced motion concerns movement. If the owner prefers,
  music for them could start only when they press the sound button. That is a one-line change of
  default.
- **Looping.** The track is 2 min 07 s. A story read slowly can outlast it, so it plays again from
  the start. Its built-in 6-second fade makes the restart gentle.
- **Volume.** The music plays at a moderate level, below full volume, as background. There is no
  volume slider: the device's own volume does that.
- **The animations listed in User Story 1 are a starting set.** The plan may refine them, and the
  owner sees them on a preview before release. Each must meet FR-001 to FR-006.
- **The club's story** gets the same transitions and sound. It has no separate finale: its last
  card, the members, gets the same finale as the member's summary.
- **The track's licence** is Pixabay's Content Licence, which allows free use on a website without
  attribution. The owner confirmed the track is royalty free.
- **The track's licence and the open-source repository.** The repository is public under MIT, but
  Pixabay's licence doesn't allow handing out a track on its own. So the file is never committed:
  the organiser uploads it to their own installation (FR-012a), as they do the club's logo.
- **Little changes on the server.** Published editions, the stored figures and the share picture
  stay as they are. The server only stores the soundtrack and serves it. Everything else is how
  the story plays in the browser.
