# Feature Specification: Entrants and Entry

**Feature Branch**: `004-entrants-and-entry`

**Created**: 2026-12-02

**Status**: Draft

**Input**: User description: "Entrants and entry for Worked All (feature 004, WORKED_ALL_SPEC.md §2, §5.2 entry block, §5.7, §11, decisions D1–D3): registration and sign-in with access keys from the shared kit (War Machines' model: callsign claimed once, key shown once, sessions, sign out everywhere, organiser-issued one-time recovery, callsigns never reopened, registration modes, optional human check, rate limits); aliases approved by the organiser; entries (contest × entrant) with eligibility from the contest's entry rule and 003's lists, the group (club) from the list or a declaration, entry declarations with locking, first-upload time for tie-breaks, withdrawal, entry explicit or automatic on first upload; short-wave listener (SWL) entrants; groups shown on leaderboards and correctable by the organiser; an entrant's own data and account deletion that keeps results reproducible; organiser operations as CLI hooks for feature 008, all audited; callsigns only, no names or emails; within the Cloudflare Free plan. First live contest WAE 2027 (D1): members plus invited clubs Swindon and Andover, with SWL entry (D2)."

## Context

Feature 002 scores an entrant against a contest given an *entrant context*: their callsign,
aliases, their group (club), their declarations (such as a power category) and when they first
uploaded. Feature 003 keeps the lists that decide who may enter. This feature gives entrants an
identity on the site and the pages to use it, lets them enter contests, and holds the facts about
each entry that scoring and leaderboards need.

It follows War Machines' sign-in model (its ADR-0004), shared through radio-kit (constitution VI):
no passwords or emails, a callsign claimed once, and a long random access key shown once. Entrants
recover a lost key through the organiser, never through self-service, so a callsign cannot be
taken over.

It is also the first feature with pages entrants use, so it establishes the site's blue-and-white
look (master spec §9, constitution IX): the theme, the page frame, and the register, sign-in,
recovery, account and entry pages. Feature 006 adds the public contest pages, leaderboards and
progress views to the same frame.

Short-wave listener entry is withdrawn (decision D12, 2026-12-02): every entrant is a licensed
amateur identified by a callsign.

Actors: **entrants** (licensed amateurs, by callsign), the **organiser** (club admin, working from
the organiser CLI), and the **site** (scheduled clean-up with no one watching).

## Clarifications

### Session 2026-12-02

- Q: How should short-wave listeners become eligible under a list-based entry rule? → A: They
  don't. Worked All no longer supports SWLs in contests (decision D12, superseding the SWL part of
  D2); listener entry is removed from the rules vocabulary, presets and generated rules pages
  (FR-024, FR-025).
- Q: Which entrant-facing pages does this feature deliver? → A: The full styled pages now: the
  site's blue-and-white frame and theme, plus register, sign in, recover, account and enter pages,
  which feature 006 extends (FR-036 to FR-040).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Claim my callsign and sign in (Priority: P1)

A member visits the site, types their callsign, and receives an access key, which the site shows
once and helps them keep (copy it, or let the browser's password manager save it). Later, on any
device, they sign in with their callsign and key and stay signed in for weeks. They can sign out,
or sign out of every device at once, and can replace their key with a new one.

**Why this priority**: Nothing else (entering, uploading, seeing personal progress) works without
an identity. WAE 2027 (D1) opens on 1 January 2027.

**Independent Test**: In a browser, register a callsign, sign in on a second browser, sign out
everywhere, and check that both sessions end; try to register the same callsign again and an
invalid one.

**Acceptance Scenarios**:

1. **Given** G4OED is on the members list and not yet registered, **When** they register as
   "g4oed/p", **Then** the site registers G4OED, shows an access key once with a clear warning that it
   can't be shown again, and signs them in.
2. **Given** G4OED is registered, **When** anyone tries to register G4OED (or G4OED/M, EA8/G4OED),
   **Then** registration is refused with "G4OED is already registered. If it's yours and you've lost
   your key, ask the organiser for a recovery code."
3. **Given** someone registers "MOIEP" (a letter O for a zero), **When** they submit, **Then** it is
   refused as not a valid callsign, with a hint to check for the letter O in place of zero.
4. **Given** registration is limited to the club's lists, **When** G9ZZZ (on no list or allowlist)
   tries to register, **Then** it is refused with "Registration is open to members of the club and
   invited clubs. Ask the organiser if you should be on the list."
5. **Given** G4OED is signed in on a phone and a laptop, **When** they choose "sign out everywhere"
   on the phone, **Then** both sessions end at once.
6. **Given** G4OED replaces their key, **When** the new key is shown, **Then** the old key stops
   working at once and every other session ends.
7. **Given** someone tries keys for G4OED repeatedly, **When** they pass the attempt limit, **Then**
   further attempts are refused for a stated period, the message says when to try again, and the
   real owner stays signed in on devices that already are.

---

### User Story 2 - Enter a contest (Priority: P1)

A signed-in entrant opens a contest and enters it. The site checks the contest's entry rule
against the lists ("members or invited clubs"), records their club, asks for any declarations the
contest requires (such as a power category in the 2015–2021 schemes; WAE 2027 has none, D3), and
confirms the entry. An eligible entrant who simply uploads a log is entered automatically.

**Why this priority**: Leaderboards and scoring are per entry; WAE 2027 needs members and invited
clubs entered with the right club.

**Independent Test**: With WAE 2027 published and the 003 test lists loaded, enter it in a browser
as a member, a Swindon member, an Andover member and a non-member; check the first three entries
and their groups, and that the non-member is refused with the rule explained.

**Acceptance Scenarios**:

1. **Given** WAE 2027 is open and M1DST is on the members list, **When** M1DST enters, **Then** an
   entry is recorded with no group, and M1DST is eligible for the overall leaderboard.
2. **Given** M0ANA is on the invited list in the ANDOVER group, **When** M0ANA enters, **Then** the
   entry's group is ANDOVER and M0ANA is eligible for the Andover leaderboard.
3. **Given** G9ZZZ is registered (open registration) but on no list, **When** G9ZZZ tries to enter
   WAE 2027, **Then** the entry is refused with the contest's rule in words: "You can enter if your
   callsign is on the members list or the invited list."
4. **Given** the 2015 Counties contest declares a power category locked on first upload, **When**
   an entrant enters, **Then** they must choose one of its options before the entry is complete,
   and can change it until their first upload to that contest is accepted, after which only the
   organiser can change it (with a reason).
5. **Given** an eligible entrant who hasn't entered uploads a log containing contacts for an open
   contest with no declarations, **When** the upload is accepted, **Then** they are entered
   automatically and their first-upload time is recorded.
6. **Given** an entrant entered on 3 January and first uploaded on 9 January, **When** a later
   upload replaces their log, **Then** their first-upload time stays 9 January (it decides
   `firstUploadAt` tie-breaks).
7. **Given** an entrant withdraws from an open contest, **When** the leaderboards are next shown,
   **Then** they no longer appear; they may re-enter before uploads close, keeping their contacts
   and first-upload time.

---

### User Story 3 - A site that looks and works like the club's (Priority: P1)

Every page this feature adds sits in the site's frame: a navy header with the club's name, clear
navigation, white surfaces, royal-blue actions and pale-sky panels, in light and dark modes. It
works on a phone as well as a desktop, with a keyboard alone, and with a screen reader.

**Why this priority**: These are the first pages entrants see; they must be usable by every
member, on the phone most will use, from day one (constitution IX).

**Independent Test**: Run the register, sign-in, recovery, account and entry flows at phone,
tablet and desktop widths, in light and dark modes, by keyboard only, through the automated
accessibility and contrast checks.

**Acceptance Scenarios**:

1. **Given** a 360-pixel-wide phone, **When** an entrant registers, signs in and enters a contest,
   **Then** nothing scrolls sideways, every control is reachable and at least 24 by 24 CSS pixels.
2. **Given** a keyboard only, **When** an entrant completes every flow, **Then** focus is always
   visible, follows the page order, and the access-key dialog traps and returns focus correctly.
3. **Given** the light and dark themes, **When** the automated contrast check runs on every colour
   pair the pages use, **Then** body text meets 7:1 and every other text and control meets WCAG 2.2
   AA.
4. **Given** a form error (invalid callsign, wrong key, rate limited), **When** it is shown, **Then**
   it is announced to screen readers, tied to its field, and states what to do next in words, not
   by colour alone.
5. **Given** the installation is another club's, **When** the pages render, **Then** the header
   shows that club's name from installation settings; nothing in the code names SDARC
   (constitution II).

---

### User Story 4 - Lost key: organiser-issued recovery (Priority: P2)

An entrant loses their key. They ask the organiser, who checks it's them (by the club's usual
means, outside the site) and issues a one-time recovery code. The entrant redeems it on the site's
recovery page, gets a new key (shown once), and everything they had (entries, contacts, scores) is
untouched.

**Why this priority**: Keys get lost over a year-long contest; without recovery an entrant is
locked out. It can follow shortly after US1.

**Independent Test**: Issue a recovery code from the CLI, redeem it in a browser, check the old
key and sessions no longer work, the new key does, entries are unchanged, and the code can't be
used twice or after it expires.

**Acceptance Scenarios**:

1. **Given** G4OED lost their key, **When** the organiser issues a recovery code with a reason,
   **Then** the code is shown to the organiser once, valid for 72 hours, all of G4OED's sessions end,
   and the action is audited.
2. **Given** a valid code, **When** G4OED redeems it, **Then** a new key is shown once, the old key
   stops working, and the code is spent.
3. **Given** a code that was used, expired, or issued for another callsign, **When** it is
   redeemed, **Then** redemption fails with a message that doesn't say which of those it was.

---

### User Story 5 - My other callsigns count as me (Priority: P2)

An entrant who upgraded (M7ABC → M0ABC) or holds a second callsign (a GB special-event call they
operate alone, a callsign used abroad) asks for it to be linked. Once the organiser approves the
alias, contacts logged under it count for that entrant, and nobody else can register it.

**Why this priority**: Real logs span callsign changes; without aliases an upgrade splits an
entrant's year. Club calls operated by many people are handled by operator credit (War Machines
ADR-0018, feature 005), not aliases.

**Independent Test**: Request an alias on the account page, approve it from the CLI, check it
shows on the entrant's account, can't be registered by anyone else, and is in the entrant's
context for scoring; revoke it and check the reverse.

**Acceptance Scenarios**:

1. **Given** M0ABC requests alias M7ABC, **When** the organiser approves it with a reason, **Then**
   M7ABC is listed as M0ABC's approved alias and appears in M0ABC's entrant context for scoring, and
   a re-score of M0ABC's open entries is requested.
2. **Given** M7ABC is M0ABC's alias, **When** anyone registers M7ABC, **Then** registration is
   refused as already in use.
3. **Given** a requested alias is another entrant's registered callsign or approved alias, **When**
   the organiser tries to approve it, **Then** approval is refused and says whose it is.
4. **Given** an approved alias, **When** the organiser revokes it with a reason, **Then** contacts
   under it stop counting for the entrant from the next re-score, and the callsign can be
   registered again.

**Later change (040, 2026-12-24)**: the entrant or an organiser can make an approved alias the
primary callsign; the old primary becomes an approved alias. Every approved callsign signs in with
the account's one key, and a list entry under any approved callsign counts for eligibility and
group. See [040](../040-primary-callsign-switch/spec.md) and ADR-0043.

---

### User Story 6 - The organiser manages entrants (Priority: P3)

The organiser lists and inspects entrants, suspends and restores accounts, issues recovery codes,
approves and revokes aliases, corrects an entry's group or declarations, withdraws or restores an
entry, sets the registration mode and its allowlist. Every change asks for a reason and is
recorded. These are the hooks the full organiser CLI (feature 008) builds on.

**Why this priority**: Needed during the season, but a small number of uses; the commands are
thin over US1, US2, US4 and US5's rules.

**Independent Test**: Run each command against a local database, check its effect, its audit entry
(actor, time, target, reason) and its exit codes and machine-readable output.

**Acceptance Scenarios**:

1. **Given** registered entrants, **When** the organiser lists entrants for WAE 2027, **Then** they
   see each entrant's callsign, group, declarations, entry date, first-upload time and status, and
   can filter by group and status.
2. **Given** an entrant abusing the site, **When** the organiser suspends them with a reason,
   **Then** their sessions end, they can't sign in, redeem a recovery code or upload, their callsign
   stays reserved, and their standing in contests is unchanged unless the organiser also withdraws
   their entries.
3. **Given** M0ANA moved from Andover to Swindon mid-season, **When** the organiser sets the entry's
   group to SWINDON with a reason, **Then** the entry moves to the Swindon leaderboard, the change is
   audited, and the contest's public changelog notes that an entrant's club was corrected.
4. **Given** any organiser command without a reason where one is required, **When** it runs,
   **Then** it exits with a usage error and changes nothing.

---

### User Story 7 - My data, and leaving (Priority: P3)

An entrant sees what the site holds about them (callsign, aliases, entries, declarations, groups,
first-upload times, sessions) and can download it. They can delete their account; their callsign
stays reserved, completed contests' published results keep their place, and nobody else's score
changes.

**Why this priority**: Privacy minimisation (constitution VII) and trust; rarely used.

**Independent Test**: Export an entrant's data from the account page; delete the account; check no
credentials, sessions or open entries remain, completed results are unchanged, and the callsign
can't be registered by someone else.

**Acceptance Scenarios**:

1. **Given** a signed-in entrant, **When** they view their account, **Then** they see every item the
   site holds about them, and can download it as a file.
2. **Given** an entrant confirms deletion by typing their callsign, **When** deletion completes,
   **Then** their key, recovery codes and sessions are gone, their entries in contests whose
   results aren't final are withdrawn and removed from leaderboards, and their callsign is reserved.
3. **Given** the deleted entrant won an award in a finalised contest, **When** the results page is
   shown, **Then** it is unchanged (final standings persist, constitution V), and a verification of
   that contest reports it as not replayable rather than as a mismatch.
4. **Given** a deleted callsign, **When** its owner returns, **Then** the organiser can restore the
   account with a recovery code; nobody can register it afresh.

---

### Edge Cases

- **Designators and two-call forms**: "G4AJA/P", "EA8/G4AJA" and "G4AJA/M0PBZ" register as their
  base callsign under the same rules as 003's lists, and the site says what it stored.
- **Two people race for one callsign**: exactly one registration succeeds; the other gets the
  "already registered" message.
- **Key typed loosely**: lower case, spaces or missing dashes in a key are accepted; a key with
  another product's prefix (a War Machines key) is refused with a hint that it belongs to another
  site.
- **Listener identifiers**: "SWL1066" or "BRS32525" is refused as not a callsign, with a note that
  the site is for licensed amateurs (D12).
- **Membership lapses after entering**: the entry stands (eligibility is judged when entering);
  whether contacts count still follows the contest's `membershipAt` (003). The organiser can
  withdraw the entry.
- **On two lists**: an entrant on `members` and on `invited` (ANDOVER) takes the group of the first
  list in the entry rule that gives a group (003's entrant context), so ANDOVER.
- **The list's group changes after entry**: the entry keeps the group it had when it was made; the
  organiser corrects it if needed (US6). The change is audited and shown in the changelog.
- **Group chosen by declaration** (`groups.from: "declaration:<id>"`): the group is the declared
  value and follows the declaration's lock.
- **Declarations required but the entrant entered by uploading**: the upload flow (005) asks for
  them; until every declaration has a value the entry is incomplete and its contacts are held, not
  scored.
- **Entering a contest that isn't open**: draft contests can't be entered; published contests can
  be entered ahead of opening; closed contests can be entered until uploads close; after that,
  entry and withdrawal are organiser-only.
- **Contest amended to a stricter entry rule while open**: amending an open contest is feature
  007's audited amendment command. This feature refuses any change to an open contest's rules,
  and 007 decides how existing entries are reviewed.
- **Suspended entrant uploads with an old session**: refused (sessions end on suspension).
- **Callsign becomes an alias after registration**: an organiser can't approve an alias that is
  another entrant's registered callsign; merging two accounts is out of scope.
- **Signed out mid-flow**: an expired session on the entry page sends the entrant to sign in and
  back to the same contest afterwards, without losing their declaration choices.
- **No JavaScript or an old browser**: the pages say plainly that a current browser is needed.
- **Rate-limit records** hold hashed addresses only and are cleared when their window ends.

## Requirements *(mandatory)*

### Functional Requirements

**Registration and sign-in**

- **FR-001**: An entrant MUST be able to register a callsign. The callsign MUST be validated and
  normalised exactly as 003 validates list entries (base callsign, designators removed, common
  letter-for-digit mistakes reported); invalid input is refused with the reason.
- **FR-002**: A callsign (or approved alias) MUST belong to at most one entrant. Registration MUST
  be atomic: concurrent attempts for one callsign give exactly one success.
- **FR-003**: On registration the site MUST generate an access key with at least 128 bits of
  entropy and Worked All's key prefix, show it once, and keep only a one-way verifier
  (constitution VII). Access keys MUST use radio-kit's shared auth with Worked All's product
  identity (constitution VI).
- **FR-004**: Sign-in MUST take a callsign and access key and start a session held in a secure,
  HTTP-only, same-site cookie and stored only as a hash. Sessions MUST expire 30 days after
  creation. Failed sign-ins MUST NOT reveal whether the callsign is registered.
- **FR-005**: A signed-in entrant MUST be able to sign out, sign out of every session, and replace
  their key; replacing the key MUST revoke the old key and every other session at once.
- **FR-006**: The installation MUST support registration modes, set by the organiser: **open**
  (any valid callsign), **lists** (callsigns on the `members` or `invited` lists, or on the
  allowlist; the default), **allowlist** (only the organiser's allowlist) and **closed**.
- **FR-007**: When the installation configures a human check (Cloudflare Turnstile), registration
  and recovery redemption MUST require it; without one configured, both MUST work without it.
- **FR-008**: Registration, sign-in and recovery redemption MUST be rate-limited per client
  address (stored only as a salted hash) and per callsign, with the limits documented. A refused
  attempt MUST say when the entrant may try again.
- **FR-009**: Deleting, suspending or resetting an entrant's credentials MUST NOT make their
  callsign available to register (constitution VII).

**Recovery**

- **FR-010**: Only the organiser MAY issue a recovery code, with a reason. The code MUST be one-time,
  have at least 128 bits of entropy, be stored only as a verifier, expire after 72 hours, and its
  issue MUST end the entrant's sessions.
- **FR-011**: Redeeming a valid code MUST issue a new access key (shown once), revoke the old key,
  and spend the code. Failure MUST NOT reveal why the code was refused.

**Aliases**

- **FR-012**: An entrant MUST be able to request an alias callsign, validated as in FR-001. Only the
  organiser MAY approve, reject or revoke an alias, with a reason.
- **FR-013**: An approved alias MUST be unique across registered callsigns and approved aliases,
  MUST appear in the entrant's scoring context, and its approval or revocation MUST request a
  re-score of the entrant's entries in open contests (the re-score itself is feature 005's).
- **FR-014**: A revoked alias MUST become available to register or approve again.

**Entries**

- **FR-015**: A signed-in entrant MUST be able to enter a contest that is published, open, or
  closed with uploads still accepted. Draft contests MUST NOT be enterable. After uploads close,
  only the organiser MAY create, withdraw or restore entries.
- **FR-016**: Eligibility MUST be decided when entering, by the contest's entry rule evaluated with
  the entrant's context and 003's lists at that moment. A refusal MUST state the rule in the same
  words as the contest's generated rules page.
- **FR-017**: The entry's group MUST come from the contest's group rule: from the lists (003's
  entrant context, at entry time) or from a declaration. It MUST then stay fixed unless the
  organiser corrects it with a reason.
- **FR-018**: Every declaration the contest defines MUST have one of its options before the entry is
  complete. An incomplete entry's contacts MUST NOT be scored.
- **FR-019**: The entrant MAY change a declaration until it locks: `never` locks when uploads close;
  `on-first-upload` locks when their first upload to that contest is accepted. After locking, only
  the organiser MAY change it, with a reason. Every declaration change MUST be kept as history.
- **FR-020**: An eligible entrant with no entry MUST be entered automatically when an upload of
  theirs is accepted for that contest (feature 005 triggers this), under the same rules as FR-015 to
  FR-018.
- **FR-021**: Each entry MUST record when it was made and the time its first upload was accepted;
  the first-upload time MUST never change once set, including after a replacement upload or a
  withdrawal and re-entry.
- **FR-022**: An entrant MAY withdraw an entry, and re-enter, until uploads close. A withdrawn entry
  MUST NOT appear on leaderboards; its contacts are kept.
- **FR-023**: The entrant context given to the rules engine for each entry MUST hold exactly the
  callsign, approved aliases, the entry's group, its declarations, the lists the entrant is on, and
  the first-upload time.

**Short-wave listeners withdrawn (D12)**

- **FR-024**: Listener entry MUST be removed from the contest rules vocabulary: the entry block's
  listener switch and the `swl` entrant field are no longer accepted, the engine no longer treats
  any entrant as a listener, and the generated rules pages no longer mention listeners. A rules
  document that still uses them MUST fail validation with a message naming D12.
- **FR-025**: Every committed preset, its golden results and its golden rules text MUST be updated
  for FR-024, with every change reviewed; scores of the presets' fixture logs MUST NOT change.

**Organiser operations**

- **FR-026**: The organiser CLI MUST provide: list and show entrants (filter by contest, group,
  status); suspend and restore; issue recovery; approve, reject and revoke aliases; set an entry's
  group or a declaration; withdraw and restore an entry; set the registration mode; add to and
  remove from the allowlist; delete an account on request. Each MUST support machine-readable
  output and the exit codes of 003's CLI.
- **FR-027**: Every state change by the organiser MUST require a reason and MUST be recorded in the
  append-only audit trail with actor, time, target and reason. Changes visible on leaderboards
  (group corrections, organiser withdrawals) MUST also appear in the contest's public changelog,
  without the reason if the organiser marks it private.
- **FR-028**: Suspension MUST end the entrant's sessions and block sign-in, recovery redemption and
  uploads; it MUST NOT change standings by itself.

**Own data and deletion**

- **FR-029**: A signed-in entrant MUST be able to view and download everything the site holds about
  them, excluding verifiers and other entrants' data.
- **FR-030**: An entrant (confirming by typing their callsign) or the organiser on their request
  MUST be able to delete the account: credentials, recovery codes and sessions are removed; entries
  in contests not yet final are withdrawn and their contacts deleted (feature 005's data, once it
  exists); final standings and awards stay (constitution V) and those contests report the entrant
  as "not replayable"; the callsign stays reserved and only the organiser can restore it, by
  recovery.

**Privacy, security and budget**

- **FR-031**: The site MUST store only callsigns, and no names, emails or addresses, for entrants
  (constitution VII). Client addresses MUST be stored only as salted hashes and only for rate
  limiting.
- **FR-032**: Keys, recovery codes, session tokens, cookies and verifiers MUST NOT appear in logs,
  error messages, audit entries or exported data.
- **FR-033**: Every state-changing request MUST pass origin (CSRF) checks; every input MUST be size-
  and format-validated with stable error codes under the versioned API; every page MUST be served
  with security headers and a content security policy.
- **FR-034**: Registering, signing in, entering, changing a declaration and withdrawing MUST each fit
  the Free-plan limits in `docs/FREE_TIER_BUDGET.md` (at most 10 ms CPU and 45 database queries per
  request). Clean-up of expired sessions, recovery codes and rate-limit records MUST run within the
  existing hourly scheduled task's budget (003, ADR 0007).
- **FR-035**: Public pages MUST show an entrant's callsign only where they have an entry on a public
  leaderboard; the registered-entrant list is visible only to the organiser.

**Site frame and entrant pages**

- **FR-036**: The feature MUST deliver the site's single-page frame (header with the installation's
  club name, navigation, footer, signed-in state) and these pages: register, sign in, recover,
  account (profile, aliases, entries, sessions, key replacement, data download, deletion), and a
  contest entry page (eligibility, group, declarations, enter and withdraw). Feature 006 adds its
  pages to this frame.
- **FR-037**: The blue-and-white theme MUST be defined once as design tokens (master spec §9:
  navy, blue, sky, line, white, ink), in light and dark modes, with every component using tokens and
  never literal colours (constitution IX).
- **FR-038**: Every page MUST work from 320 CSS pixels wide to desktop, be fully keyboard operable
  with visible focus, label every control, announce errors, convey no state by colour alone, and
  meet WCAG 2.2 AA; an automated contrast test MUST check every token pair used in both themes.
- **FR-039**: The access-key display MUST let the entrant copy the key, offer it to the browser's
  password manager, and require them to confirm they have kept it before continuing.
- **FR-040**: Pages MUST NOT load fonts, scripts, analytics or images from third-party services
  (constitution IX); the human check (FR-007) and Cloudflare Web Analytics (spec 041,
  ADR-0044) are the only exceptions, and only when configured.

### Key Entities

- **Entrant**: one registered identity: a callsign (unique, never reopened), status (active,
  suspended, deleted), and registration time.
- **Credential**: an access key or recovery code, kept as a verifier, with issue, use, expiry and
  revocation times; at most one live access key per entrant.
- **Session**: a signed-in device, kept as a token hash with creation, last-seen, expiry and
  revocation times.
- **Alias**: another callsign of an entrant, with status (requested, approved, rejected, revoked),
  who decided, when and why.
- **Registration settings**: the installation's registration mode, allowlist, and whether a human
  check is configured.
- **Entry**: an entrant in one contest: status (incomplete, active, withdrawn), group, declarations,
  entered-at, first-upload time, and who made it (entrant, automatic, organiser).
- **Declaration change**: a dated record of a declaration's old and new value, who changed it and
  why.
- **Rate-limit window**: a hashed client address or a callsign, an action, a count and the window's
  end.
- **Audit entry** (shared with 003): actor, time, action, target and reason for every organiser
  change.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A member on a phone can go from the site's front page to registered, signed in and
  entered in WAE 2027 in under 2 minutes, without help.
- **SC-002**: In 100 concurrent attempts to register one callsign, exactly one succeeds, every time.
- **SC-003**: A full scan of the database, logs and exports after a test season finds no access key,
  recovery code, session token, plain client address, name or email.
- **SC-004**: A lost key is replaced with one organiser command and one entrant action, and the old
  key fails on the very next attempt.
- **SC-005**: For the entry rule of every historical preset and WAE 2027, eligibility decisions on a
  fixed set of test entrants match the rule as written on the contest's generated rules page in
  100% of cases.
- **SC-006**: The WAE 2027 dress rehearsal (members M1DST and G4OED, a Swindon member, an Andover
  member, non-member G9ZZZ) gives entries with the right groups for the first four and a clear
  refusal for G9ZZZ, and each club leaderboard's eligible entrants are exactly that club's.
- **SC-007**: 100% of organiser state changes produce an audit entry with actor, time, target and
  reason.
- **SC-008**: Guessing a key is infeasible within any contest's lifetime: keys have 130 random
  bits; past 20 wrong keys for a callsign in an hour, wrong keys are refused with a retry time
  while the right key still signs in; one address can make at most 30 attempts an hour
  (amended 2026-12-08, ADR-0026: the old per-callsign cap let strangers lock owners out).
- **SC-009**: Every entrant request in FR-034 measures within the Free-plan limits in the Workers
  runtime, with the measurements recorded in `docs/FREE_TIER_BUDGET.md`.
- **SC-010**: After an account deletion, no credential, session or open entry remains for it, every
  other entrant's score is unchanged, and published final results are byte-for-byte unchanged.
- **SC-011**: Every page passes automated accessibility checks with no serious or critical
  violations at phone and desktop widths in both themes, and every flow completes by keyboard alone.
- **SC-012**: After removing listener entry, every preset validates and scores its fixture log to
  exactly its previous golden totals.

## Assumptions

- radio-kit's `auth` and `web` modules (001 US3 and the kit's web plumbing: key dialog, remembered
  key, API client) are extracted from War Machines in the local, unpublished radio-kit, with Worked
  All's product identity (`WA` key prefix, `__Host-wa_session` cookie); this feature consumes them
  and doesn't copy them (constitution VI). If they aren't ready, extracting them is part of this
  feature's plan.
- Registration mode **lists** is the default, matching D2 (members plus invited clubs); clubs can
  switch to open.
- Eligibility is judged when entering, not continuously; per-contact membership is 003's
  `membershipAt`.
- Feature 005 owns uploads, contacts and re-scoring; this feature provides the entry and its
  automatic creation, the first-upload time, the entrant context, and re-score requests.
- Club call signs operated by many people are handled by operator credit (War Machines ADR-0018) in
  feature 005, not by aliases.
- Retention of contacts after a contest ends follows a later decision (feature 007); deletion here
  covers what the entrant asks to remove.
- No email or SMS: recovery goes through the organiser, as in War Machines.
- Rate limits default to 20 sign-in or recovery attempts per callsign per hour, 30 attempts per
  client address per hour, and 5 registrations per client address per hour; organisers may tighten
  them.
- The site frame follows War Machines' single-page approach (one Worker serves the pages and the
  API, constitution I); the home page and contest pages beyond entry are feature 006's.
- Removing listener entry (D12) changes no historical result: the fixture logs have no listener
  entrants, and 2015–2021 schemes are re-expressed with today's conventions anyway (D11).
