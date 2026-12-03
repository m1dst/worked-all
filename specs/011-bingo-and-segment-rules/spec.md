# Feature Specification: Callsign Bingo and Per-Segment Rules

**Feature Branch**: `011-bingo-and-segment-rules`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "Feature 011: the two new engine primitives that WORKED_ALL_SPEC.md §6 marks ★ and §12 phase 4 schedules: per-segment rules (Monthly Mini-Challenges: a contest with one-month segments, each counting something different) and Callsign Bingo (each entrant gets a deterministic card of targets, seeded and committed like War Machines' fleet; lines and a full house earn bonuses). Constitution III: added generically, with an ADR, tests and a schema and engine version bump; historical presets unchanged."

## Context

The engine (002) expresses every past SDARC scheme and most of §6's new ideas without code. Two
of §6's ideas need something it can't yet say:

- **Monthly Mini-Challenges**: a year-long contest whose months each collect something different
  ("continents in January, 6 m squares in February, club stations in March…"). Today a segment can
  only narrow which contacts count. It can't change *what* counts (the entity), how it's counted,
  or its points.
- **Callsign Bingo**: every entrant gets their own card of targets (countries, prefix initials,
  squares). Working a target marks its square, and completed lines and a full house earn bonuses.
  Today every entrant chases the same set; nothing in a rules document can give each entrant
  different targets.

Constitution III says a scheme that can't be expressed is a missing *generic* primitive: added to
the vocabulary with an ADR, tests and a version bump, never as contest-specific code. Constitution
IV allows the engine one kind of randomness: an injected deterministic seed. Bingo cards need
exactly that, with the fairness of War Machines' hidden fleets: the seed is chosen before anyone
plays, its fingerprint is published, and it's revealed afterwards so anyone can check every card.

This feature adds both primitives, two presets that use them, and what entrants and organisers
see. With them, phase 4's outcome ("next year's scheme designed in an afternoon",
WORKED_ALL_SPEC §12) includes these two formats.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A year of monthly mini-challenges (Priority: P1)

An organiser writes one contest for the year with twelve monthly segments. Each month says what
it counts: January counts continents, February counts 6 m squares, March counts club stations
worked on club nets, and so on. Each month can have its own targets, its own counting, its own
points and its own bonuses. Entrants see this month's challenge and their progress in it. Each
month has a leaderboard and winners, and the year has an overall table that adds the months up.

**Why this priority**: It extends segments, which already exist (2018's three periods), and it
gives the club a fresh goal every month (§6). It's the smaller of the two primitives and the base
for any later per-segment idea.

**Independent Test**: Score a synthetic year of logs against a twelve-month preset, and compare
each month's and the year's standings with hand-computed golden results. Check the rules page
describes each month, and that every historical preset still scores to its golden results.

**Acceptance Scenarios**:

1. **Given** a contest whose segments each set their own entity, valid set, counting, points or
   bonuses, **When** a contact is uploaded, **Then** it is scored only under the rules of the
   segment its time falls in, and a contact outside every segment counts nowhere.
2. **Given** such a contest, **When** an organiser validates it, **Then** a segment's override is
   checked as strictly as the whole contest's: an unknown field, an empty valid set, or a board
   naming a missing segment are errors.
3. **Given** per-segment leaderboards and a whole-contest leaderboard, **When** results are
   computed, **Then** each month ranks on its own rules, and the whole contest's board combines
   the months as the document says (sum of month scores, or count of months entered).
4. **Given** the rules page, **When** an entrant reads it, **Then** each month's section says
   what it counts, how, and what bonuses it gives, generated from the document.
5. **Given** an entrant's page, **When** a month is under way, **Then** it shows that month's
   challenge, their progress in it, and their standing in each month so far.
6. **Given** any historical preset (no segment overrides), **When** it is scored, **Then** its
   results are unchanged.

---

### User Story 2 - Callsign Bingo (Priority: P1)

An organiser writes a Bingo contest: the targets come from a set (prefix initials, European
countries, UK squares), each card is 5×5 (or 3×3 or 4×4), there may be a free centre square,
and the bonuses for a line and a full house are set. When the contest is published, every
entrant's card is fixed. An entrant opens the contest and sees their card. Each contact with a
target marks its square ("DL worked 12 Mar 14:02 on 20 m"). Completing a row, column or diagonal
earns the line bonus once per line, and a full house earns its bonus. The leaderboard ranks by
points, with time of completion as the tie-break, as the document says.

**Why this priority**: It's §6's most visual idea and the first format where entrants chase
different targets. It reuses War Machines' proven approach to fair, seeded randomness.

**Independent Test**: With a fixed seed, generate cards for known callsigns and compare them with
golden cards. Score synthetic logs and compare each entrant's marked squares, lines, bonuses and
standings with hand-computed golden results. Check the same seed gives the same cards on every
platform.

**Acceptance Scenarios**:

1. **Given** a Bingo contest and its seed, **When** an entrant's card is generated, **Then** it
   holds distinct targets from the document's set, laid out the same on every platform, and
   depends only on the seed, the entrant's callsign and the rules.
2. **Given** a card, **When** the entrant works a target, **Then** the earliest contact for it
   marks the square, and a later or duplicate one doesn't change anything.
3. **Given** a card with every square in a row marked, **When** scores are computed, **Then** the
   line bonus is awarded once for that row; the same holds for each column and, if the document
   includes them, the diagonals; a full card earns the full-house bonus.
4. **Given** a free centre square, **When** lines are checked, **Then** that square counts as
   marked from the start.
5. **Given** a set with fewer targets than a card needs, **When** the document is validated,
   **Then** it is refused, naming the shortfall.
6. **Given** the contest's page, **When** a signed-in entrant looks at their own card, **Then** each
   square shows its target and, once worked, the contact, when, and on which band (with a ✓ and
   words, never colour alone), and completed lines are announced in words.
7. **Given** an entrant's public page, **When** anyone visits it, **Then** the card shows each
   target, whether it is marked and on which band, and the lines, but never a worked callsign or a
   contact time (as other progress pages, 006).

---

### User Story 3 - Fair, verifiable cards (Priority: P2)

Before the contest is published, the organiser can't know (or choose) who gets which card.
When it's published, the site shows a fingerprint of the secret seed. After uploads close, the
seed is revealed. Anyone can then check, with the site's page or the open-source command, that
every card came from that seed and that the seed matches the fingerprint published at the start.

**Why this priority**: Fairness has to be visible to the club, as War Machines does it. But a
Bingo contest can run before the reveal exists.

**Independent Test**: Publish a Bingo contest; check the fingerprint is shown and the seed isn't
readable anywhere (API, pages, backups' public parts). Close uploads; check the seed is revealed,
the fingerprint matches, and the verifier confirms every card.

**Acceptance Scenarios**:

1. **Given** a Bingo contest, **When** it is published, **Then** a seed is generated securely by
   the site (not chosen by the organiser), stored privately, and its fingerprint is published on
   the rules page.
2. **Given** an open contest, **When** anyone asks the site for the seed, **Then** nothing reveals
   it before uploads close; an entrant's own card is shown, but the seed isn't.
3. **Given** uploads have closed, **When** anyone looks, **Then** the seed is shown beside its
   fingerprint, and the verifier (a page and a command) recomputes the fingerprint and any card.
4. **Given** a contest amended after publishing (008), **When** the amendment would change any
   card, **Then** it is refused unless the cards are explicitly kept (the seed never changes once
   published).

---

### User Story 4 - Designed and checked like any scheme (Priority: P2)

The two new presets, "Monthly Mini-Challenges" and "Callsign Bingo", ship with synthetic fixture
logs and golden results. They can be created for next year with 008's `contest new`, previewed
with `contest preview`, and tried in the playground (010). The playground shows a Bingo card for
each log, from a playground seed that is clearly marked as not the contest's.

**Why this priority**: Without presets and the playground, organisers would have to learn the new
vocabulary from the reference. It builds on US1 and US2.

**Independent Test**: Both presets validate, score their fixtures to golden results and render
golden rules text. In the playground, both score sample logs, and the Bingo results show cards.

**Acceptance Scenarios**:

1. **Given** the presets, **When** they are validated and scored, **Then** they pass like every
   other preset (constitution VIII).
2. **Given** the playground, **When** a Bingo draft is scored, **Then** each entrant's card and
   marked squares are shown, with a notice that the cards come from a playground seed and will
   differ on the real contest.
3. **Given** `contest preview` (008), **When** a Bingo or per-segment contest is previewed,
   **Then** it scores like any other, using the contest's stored seed or, for a file not yet
   published, a preview seed that is said to be one.

---

### User Story 5 - The site explains the new formats (Priority: P3)

The rules pages, Help and the organiser's guide explain monthly challenges and Bingo in plain
words: how a month's challenge works, what a line is, why the card is fair, and when the seed is
revealed.

**Why this priority**: Documentation. The formats work without it, but entrants and organisers
need it to trust them.

**Independent Test**: The rules text for both presets is generated and golden. Help and the
organiser's guide name the commands and pages that exist.

**Acceptance Scenarios**:

1. **Given** a Bingo contest's rules page, **When** read, **Then** it explains the card, lines,
   bonuses, and the fingerprint and reveal, all generated from the document.
2. **Given** Help, **When** an entrant looks up Bingo or monthly challenges, **Then** it explains
   them and links the verifier.

---

### Edge Cases

- **A contact at a segment boundary** belongs to the segment whose period contains its time
  (start inclusive, end exclusive), as segments already work.
- **Segments that overlap or leave gaps**: overlaps are refused (as today); gaps are allowed, and
  contacts in a gap count on no per-segment board.
- **A segment override and a leaderboard override for the same thing**: the leaderboard's wins on
  that leaderboard, and the document's rules text says so.
- **The whole-contest board of a monthly contest** is the sum of month scores (default) or the
  count of months with a score above zero ("months entered"); anything else is refused.
- **A Bingo target that's already worked before the contest starts**: contacts outside the
  period don't count, as everywhere.
- **Two targets on one card mapping to the same contact** (a country that is also a prefix
  initial): only if the document asks for mixed target kinds. By default a card draws from one
  set, so this can't happen. With mixed kinds, one contact may mark several squares.
- **An entrant who changes callsign or adds an alias** keeps the card of their registered
  callsign (aliases don't change cards).
- **An entrant who registers after publishing** gets their card at once: cards depend only on
  the seed and the callsign, not on when anyone joined.
- **A card for a callsign that never enters** exists only in principle; nothing is stored for it.
- **The country file or a list changes while the contest is open** (the country file follows
  updates by default): cards don't change. They draw from the target set recorded with the seed,
  and a target on a card counts even if the update removed it from the set.
- **An entrant deletes their account**: their stored card is deleted with their other contest data
  (004).
- **Very small sets** (fewer targets than squares) are refused by validation; sets just big enough
  give every entrant the same targets in a different layout, and validation warns.
- **The seed is lost** (a restore from an old backup): the backup includes the seed in its
  private part, so cards survive a restore. A contest restored without its seed can't be scored
  and says why.
- **Free plan**: a card is computed once per entrant per contest and kept, not recomputed per
  contact. Marking squares costs no more than counting entities does today.

## Requirements *(mandatory)*

### Functional Requirements

**Per-segment rules**

- **FR-001**: A segment MUST be able to override, for contacts in it:
  - what counts (entity and valid set);
  - the contact filter;
  - how often something counts (`countOncePer`);
  - points and multipliers;
  - aggregation;
  - bonuses.

  Anything not overridden comes from the contest.
- **FR-002**: Each contact MUST be scored only under the rules of the segment containing its time;
  per-segment leaderboards MUST rank on that segment's rules.
- **FR-003**: A whole-contest leaderboard of a contest with per-segment rules MUST combine segment
  scores as the document says: the sum of segment scores (default), or the number of segments in
  which the entrant scored.
- **FR-004**: Validation MUST check every segment override as strictly as the contest's own rules,
  and reject anything it can't check.
- **FR-005**: The rules page, entrant pages and leaderboards MUST present each segment's rules,
  progress and standings, generated from the document.

**Bingo**

- **FR-006**: A rules document MUST be able to declare a Bingo card:
  - its size (3×3, 4×4 or 5×5);
  - the valid set its targets come from;
  - an optional free centre square (odd sizes only);
  - whether diagonals count as lines;
  - points for each line and for a full house;
  - an optional per-square point value.
- **FR-007**: Each entrant's card MUST be generated deterministically from the contest's seed, the
  entrant's registered callsign, the rules, and the target set as it stood when the seed was
  created. That set is recorded with the seed and never follows later country-file or list updates,
  so every card, including those of entrants who join later, draws from the same set. A card holds
  distinct targets from that set and is identical on every platform the engine runs on
  (constitution IV, V). A target on an entrant's card always counts for that card, even if a later
  reference-data update removes it from the set.
- **FR-008**: The earliest counting contact for a target on the entrant's card MUST mark its
  square. Lines and the full house MUST be awarded their bonuses once each, deterministically, in
  reduce; scores MUST equal a full rebuild whatever the upload order.
- **FR-009**: Validation MUST refuse a card bigger than its set, a free square on an even card, and
  bonuses without a card. It MUST warn when the set is barely bigger than the card.
- **FR-010**: The site MUST show each card with every square's target, whether it is marked (and on
  which band), and the completed lines in words. That is all the public sees, as with progress
  grids (006 FR-014): never the worked callsign or the contact's time. The signed-in entrant also
  sees, for their own card, the contact that marked each square.

**The seed**

- **FR-011**: The seed of a Bingo contest MUST be generated by the site with a secure random source
  when the contest is published, never supplied by the organiser and never at draft registration.
  A draft can be replaced, so an organiser could otherwise retry until the cards suited them. The
  seed is stored privately and never changed afterwards. Drafts and previews use a preview seed
  that is said to be one.
- **FR-012**: The site MUST publish the seed's fingerprint (a cryptographic hash) on the rules page
  from publication, MUST NOT reveal the seed before the contest's uploads close, and MUST reveal it
  on the rules page afterwards.
- **FR-013**: A verifier (a page on the site and an organiser command) MUST recompute the
  fingerprint from the revealed seed and the frozen target set (published with it), and any
  entrant's card from them and the callsign.
- **FR-014**: The seed MUST be included in backups (008) and survive a restore. An amendment (008)
  that would change any card MUST be refused.

**Presets, tools and docs**

- **FR-015**: Two presets ("Monthly Mini-Challenges 2028" and "Callsign Bingo 2028") MUST ship with
  synthetic fixture logs, hand-computed golden results and golden rules text (constitution VIII).
- **FR-016**: 008's `contest preview` and 010's playground MUST support both primitives. Where no
  contest seed exists, a preview seed is used and said to be one.
- **FR-017**: The schema version and engine version MUST change as constitution III requires, with
  an ADR for each primitive. Every existing rules document MUST stay valid and score to its golden
  results unchanged (constitution VIII).
- **FR-018**: Help, the organiser's guide and the rules text MUST explain both formats, the
  fingerprint and the reveal.

**Platform, privacy and access**

- **FR-019**: Card generation and marking MUST stay within the Free plan: a card is computed once
  per entrant per contest and stored; marking adds no more work per contact than counting an entity
  does today.
- **FR-020**: Cards, marks and the fingerprint are public, like progress. The seed is private until
  uploads close. No new personal data is stored.
- **FR-021**: The card view MUST meet the site's accessibility standard (constitution IX): a real
  table with row and column headers, each square's state in text and symbol, keyboard reachable,
  usable at phone width.

### Key Entities

- **Segment rules**: the per-segment overrides of a contest's counting rules.
- **Bingo card definition**: size, target set, free square, diagonals, line, full-house and square
  points.
- **Contest seed**: a secret random value per Bingo contest, the target set frozen with it, their
  public fingerprint, and the time the seed is revealed.
- **Entrant card**: the targets on an entrant's card, in order, derived from the seed, callsign and
  rules (stored once per entrant per contest).
- **Card marks**: the earliest contact for each target on the card, and the completed lines,
  derived from scoring.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Both new presets validate, score their fixtures to hand-computed golden results, and
  render golden rules text; every existing preset's golden results and rules text are unchanged.
- **SC-002**: For a fixed seed and rules, every card for 1,000 test callsigns is identical in Node,
  the Workers runtime and a browser, and every card holds distinct targets.
- **SC-003**: For randomised upload orders and batch splits, Bingo and per-segment scores equal a
  full rebuild (the property test of constitution IV).
- **SC-004**: Before uploads close, no response, page or public file exposes a Bingo seed (checked
  by test). After they close, the published fingerprint matches the revealed seed for every Bingo
  contest.
- **SC-005**: Scoring a 500-contact upload batch against a 5×5 Bingo contest and against a
  twelve-segment contest stays within the Workers Free plan's CPU budget used for every other
  contest (docs/FREE_TIER_BUDGET.md).
- **SC-006**: An organiser can create next year's monthly or Bingo contest from its preset and see
  it scored in the playground, with no code change.
- **SC-007**: The card view passes the site's automated accessibility checks in both themes at
  phone and desktop widths.

## Assumptions

- **Line definition**: rows and columns always count; diagonals count when the document says so
  (default yes). A full house is every square marked.
- **Card layout**: targets are placed by a seeded shuffle of the target set, then the first N×N
  are taken, row by row. The free centre square (when asked for) replaces the middle target.
- **Seed generation and reveal** follow War Machines' fleet: a random secret, a SHA-256
  fingerprint published at creation, and the reveal after the contest. Here the reveal comes when
  uploads close (scores can no longer change).
- **Cards for callsigns**: the registered callsign (upper case, as stored) is the card's input.
  Aliases don't change cards.
- **The whole-contest board of a monthly contest** sums segment scores by default (the "Club Net
  Ladder" and "Monthly Mini-Challenges" ideas in §6).
- **Schema**: `worked-all/contest@1` gains optional fields, so existing documents stay valid.
  Whether that is a minor bump of the same schema or `@2` is decided in the plan, following
  constitution III and the 002 ADR on schema versions.
- **Mixed target kinds** on one card (countries and prefix initials together) are out of scope.
  One card draws from one valid set.
- **The playground's cards** come from a fixed playground seed shown on the page, never the
  contest's.
- **Dependencies**: 002 (engine, presets, golden harness), 003 (valid sets), 005 (incremental
  scoring and rebuild), 006 (public pages), 007 (results and awards), 008 (contest commands,
  amendments, backups), 010 (playground).
