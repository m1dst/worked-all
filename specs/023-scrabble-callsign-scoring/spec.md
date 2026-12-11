# Feature Specification: Scrabble callsign scoring and secret bonuses

**Feature Branch**: `023-scrabble-callsign-scoring`

**Created**: 2026-12-05

**Status**: Implemented (2026-12-05; branch 023-scrabble-callsign-scoring, not yet merged)

**Input**: User description: "Scrabble-style callsign contests in Worked All, matching SDARC's Scrabble 2026 game (new.sdarc.net/competitions/scrabble-2026, scored by m1dst/SdarcFunctions `ScrabbleBonusCalculator.cs` and `AdifLogImporter.cs`), with flexible secret time bonuses: a letter-value points function; secret bonus multipliers that are committed when the contest is published and revealed later; a pool of bonus rules from which an admin command draws a different set for each game at random; a scrabble-2026 preset and a template for future years; docs, rules page and playground support; callsign tiles on leaderboards as a nice-to-have. Out of scope: dictionary or word-forming games (a separate app, like War Machines) and DX-cluster spot scoring (a possible follow-up)." Owner decision 2026-12-05: keep Scrabble in Worked All rather than build a separate site.

## Context

SDARC ran **Scrabble 2026** (1 January to 30 November 2026) on its old scoring service. The rules
page explains the letter values and says there are secret double and triple bonuses. Reading the
old service's source shows how the game was actually scored, and this feature must reproduce it:

- **A contact's value** is the worked callsign as logged, scored letter by letter: A E I O N R T L S U
  = 1, D G = 2, B C M P = 3, F H V W Y = 4, K = 5, J X = 8, Q Z = 10; each digit scores its face value;
  any other character (`/`, `-`) scores 0. The full logged call counts, so `G4ABC/P` scores the P.
  Example: K1ABC = 5 + 1 + 1 + 3 + 3 = 13.
- **Bonuses** multiply a contact's value by 2 or 3 when its time (UTC) matches that month's double or
  triple rule. When both match, only the triple applies. The 2026 rules, as the 2026 service ran them
  (SdarcFunctions `ScrabbleBonusCalculator.cs` at 5f86c284db; corrected 2026-12-11, see the note below):

  | Month | Double (×2) | Triple (×3) |
  |---|---|---|
  | January | 09:00 (the minute) | any Friday, 17:00 to 17:59 |
  | February | the 14th | the 28th |
  | March | the hour or minute contains a 3 (03:xx, 13:xx, 23:xx, xx:03, xx:13, xx:30–xx:39 …) | the first Monday |
  | April | the first Sunday | the 15th |
  | May | minute 3, 7 or 11 of any hour | any minute divisible by 13 (0, 13, 26, 39, 52) |
  | June | the 21st | 12:00 |
  | July | the hour or minute contains a 7 (07:xx, 17:xx, xx:07, xx:17 …) | the 4th |
  | August | any Thursday | 08:08 |
  | September | any Monday, 00:00 to 00:59 | Friday the 13th |

  Note (2026-12-11): this table first gave March 13:37, July 07:07, August 22:22 and September Monday
  00:00, from SdarcFunctions at ebfab189c6. The deployed service had already changed those four rules;
  with the table above, every one of the 147 published 2026 league rows is reproduced from the logs.
  | October | the 31st | 00:00 |
  | November | any Thursday at 11:11 | the 30th |

- **The monthly score** is the entrant's **single highest-valued contact** in that month after its
  bonus. It is not a total.
- **The overall score** is the sum of the monthly scores. The monthly and overall winners are marked.
  Equal scores share a place.

The rules engine already covers most of this: monthly periods, a "best one per period" total, a year
table that adds up the periods, conditions on the contact's date and time (including "minute
divisible by"), and multipliers where only the largest applies. Three things are missing, and each
one is a missing engine primitive under Constitution III, to be added generically:

1. **Letter-value points.** A contact's points come from the letters of a callsign field, using a
   value table that the contest file defines.
2. **Secret bonuses.** Bonus rules that apply to scoring but are hidden from entrants until they are
   revealed. They use the same commit-and-reveal fairness as Bingo's seed (feature 011): a
   fingerprint is published when the contest opens, and the rules are revealed later so anyone can
   check them.
3. **A bonus rule pool.** A curated collection of bonus rule templates. The organiser's tooling draws
   from it at random so every game is different.

Differences from 2026 that this spec accepts:

- **Short-wave listeners.** In 2026, SWLs could enter as "SWL" plus a suffix. Worked All dropped SWL
  entry (decision D12, feature 004), so the preset doesn't offer it.
- **Shared callsigns.** The 2026 rule that shared special-event and contest calls don't count, but
  an operator's own short contest call does, is handled by Worked All's existing operator-credit
  rules.

## Clarifications

### Session 2026-12-05

- Q: Do scores show secret bonuses before the reveal? → A: Yes. Scores and leaderboards include
  bonuses live, as in 2026. Explanations show that a secret bonus and its multiplier applied, but
  not the rule, until the reveal.
- Q: When are a month's secret bonuses revealed? → A: As in 2026, every month stays open for uploads
  until the contest's uploads close, and all bonuses are revealed together then.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Score callsigns by their letters (Priority: P1)

An organiser writes a contest in which each counting contact is worth the Scrabble value of the
worked callsign. The values come from a table in the contest file, so another game can use other
values (for example Morse length, or a different language's tiles).

**Why this priority**: It is the heart of the game. Without it, no Scrabble contest can be expressed.
With it alone, a Scrabble contest with public bonuses (or none) can already run.

**Independent Test**: Validate a contest whose points use the letter values above. Score a synthetic
log, then compare each contact's value and the monthly-best and overall totals with hand-computed
golden results. Also compare the letter scoring with the 2026 calculation over a corpus of callsigns.

**Acceptance Scenarios**:

1. **Given** the Scrabble value table, **When** K1ABC is worked, **Then** the contact is worth 13.
2. **Given** the table scores the full logged call, **When** G4ABC/P is worked, **Then** it is worth
   the value of G4ABC plus 3 for the P, and the `/` scores nothing.
3. **Given** a table that scores the base callsign instead, **When** G4ABC/P is worked, **Then** it is
   worth the same as G4ABC.
4. **Given** a table with digits set to "face value", **When** a callsign contains 9, **Then** the 9
   scores 9. **Given** a table that lists digit values explicitly, **Then** those values are used.
5. **Given** a value table that is missing letters, has a negative or non-whole value, or has a key
   longer than one character, **When** the file is validated, **Then** it is refused with a coded
   reason that points at the setting.
6. **Given** a contest using letter values, **When** its rules page is generated, **Then** it shows
   the value table grouped by value (as in 2026: "1 point: A, E, I, …") with a worked example.
7. **Given** monthly periods, each totalled by "best one contact", and a year table that adds up the
   periods, **When** an entrant's best contact in March is worth 31, **Then** their March score is
   31, and their overall score is the sum of their monthly scores.

---

### User Story 2 - Secret bonuses, committed and revealed (Priority: P1)

An organiser adds bonus multipliers that entrants can't see: "double between 13:37 and 13:38 in
March". The contest's public rules say that secret bonuses exist, how big they can be, and when they
will be revealed. A fingerprint of the secret rules is published when the contest opens, so the
organiser can't change them afterwards without it showing. Once a period's uploads close, that
period's rules are revealed. Anyone can then see which contacts earned a bonus and check the rules
against the fingerprint.

**Why this priority**: Secret bonuses are what make the game different from a plain table, and they
need the most care. A hidden rule must not leak, and a revealed one must be verifiable.

**Independent Test**: Publish a contest with secret bonuses. Check that nothing public shows the
rules: rules page, API, explanations, upload preview, entrant pages, or the public parts of backups.
Check that scores include the bonuses and that the fingerprint is shown. Close a period's uploads.
Check that period's rules are revealed, the fingerprint matches, and explanations now name the bonus
each contact earned.

**Acceptance Scenarios**:

1. **Given** a contest with secret bonuses, **When** it is published, **Then** its rules page says
   secret bonuses exist, gives the multipliers used (for example "×2 or ×3; only the largest
   applies"), says when they are revealed, and shows a fingerprint of the secret rules. It does not
   describe any rule.
2. **Given** an open period, **When** anyone asks the site for that period's secret rules or for an
   explanation of a contact that earned one, **Then** nothing reveals the rule. Scores and
   leaderboards include bonuses as soon as a contact earns them, as in 2026 (owner decision
   2026-12-05, Q1). A contact's explanation shows its base value, that a secret bonus applied and the
   multiplier ("13 × 3, secret bonus = 39"), but not which rule.
3. **Given** a period's uploads have closed, **When** anyone looks, **Then** that period's rules are
   shown in plain words beside the fingerprint. Explanations show which bonus each contact earned,
   and the verifier (a page and a command) recomputes the fingerprint from the revealed rules.
4. **Given** a published contest, **When** the organiser tries to change a secret rule, **Then** it
   goes through the existing audited amendment, the fingerprint changes, and the public changelog
   says the secret bonuses were amended (without revealing them before their time).
5. **Given** the secret rules are short and come from a known pool, **When** someone tries to guess
   them by computing fingerprints of likely rule sets, **Then** they can't: the fingerprint includes
   a secret random value that is revealed with the rules.
6. **Given** an organiser or admin, **When** they use the organiser tooling, **Then** they can always
   see the secret rules and which contacts earned them.
7. **Given** both a double and a triple rule match a contact, **When** it is scored with "largest
   only", **Then** it is tripled, not multiplied by six. **Given** stacking is chosen instead, **Then**
   the multipliers multiply.

---

### User Story 3 - Draw a different set of bonuses for each game (Priority: P2)

Before a new Scrabble year, the organiser runs one command. It draws, for each month, one double and
one triple rule at random from a pool of templates, such as "a fixed minute (13:37)", "a repeating
time on a weekday (Thursday 11:11)", "the nth weekday of the month", "a day of the month", "Friday
the 13th", "the last day of the month", "minutes in a set", "minutes divisible by n", "an hour on a
weekday", themed dates (Halloween, the longest day, Christmas Eve) and band or mode rules ("contacts
on 6m"). Each drawn rule has a plain description for the reveal, and the result is written into the
contest's secret bonuses.

**Why this priority**: It saves the organiser inventing 22 rules a year and keeps each game fresh. A
contest can still run with hand-written secret bonuses without it.

**Independent Test**: Draw a year's bonuses twice with the same seed and check the results are
identical. Draw with a different seed and check they differ. Check that every drawn rule can match at
least one minute in its period, that no rule repeats across the year, and that the output validates.

**Acceptance Scenarios**:

1. **Given** a contest with monthly periods and a draw specification ("one ×2 and one ×3 per
   period"), **When** the organiser runs the draw with a seed, **Then** each period gets that many
   rules, and rerunning with the same seed and pool gives exactly the same rules.
2. **Given** a period with no Friday the 13th, or a 30-day month, **When** rules are drawn, **Then**
   no rule that can't occur in that period is chosen (Friday the 13th; the 31st).
3. **Given** a year's draw, **When** it is checked, **Then** no template with the same settings is
   used twice, and the same kind of template isn't used in consecutive months unless the pool runs
   out.
4. **Given** a drawn rule, **When** the reveal happens, **Then** its description reads naturally
   ("Thursdays at 11:11 UTC", "Friday the 13th, all day", "any minute divisible by 13").
5. **Given** an organiser who wants to replace one drawn rule, **When** they redraw a single period or
   edit it by hand before publishing, **Then** the rest of the draw is untouched.
6. **Given** the draw has run, **When** the contest file is saved, **Then** the secret rules are not
   written anywhere that is committed to the public repository (see FR-016).
7. **Given** the pool, **When** an organiser lists it, **Then** each template shows its description,
   its settings and the rough share of a month it covers. The covered share lets them judge how
   generous a rule is: 13:37 on one day is rare, and "the 14th" is a whole day.

---

### User Story 4 - The Scrabble presets (Priority: P2)

The scheme library gains **scrabble-2026**, the real 2026 game with its bonuses revealed (the game is
over), and a template for future years whose secret bonuses are drawn rather than fixed.
`rules-for-agents.md` gets a recipe row, the rules reference documents the new settings, and the
rules playground can run a Scrabble contest.

**Why this priority**: Constitution VIII requires every historical SDARC scheme as a committed rules
document with golden results. The template is how the club runs 2027.

**Independent Test**: Validate scrabble-2026 and score a synthetic fixture log to golden results.
For every minute from 1 January to 30 November 2026, check the preset's multiplier equals the 2026
calculator's. Create a 2027 contest from the template, draw its bonuses, preview it with logs, and
read its rules page.

**Acceptance Scenarios**:

1. **Given** scrabble-2026, **When** each of the 480,960 minutes from 1 January to 30 November 2026
   is checked, **Then** its multiplier (×1, ×2 or ×3) is the same as the 2026 calculator's.
2. **Given** scrabble-2026 and a synthetic log, **When** it is scored, **Then** each monthly score is
   that month's best contact after bonus, the overall score is their sum, and both equal the golden
   results.
3. **Given** the template, **When** the organiser creates a contest from it for a new year and runs
   the draw, **Then** the contest validates, its rules page reads like the 2026 page, and its
   bonuses are secret.
4. **Given** the playground, **When** someone pastes a Scrabble contest, **Then** it shows the rules
   page and scores pasted logs. **Given** a secrets file is pasted as well, **Then** it is checked
   against the contest's fingerprints (✓ or ✗ per period, in words), and its bonuses are applied and
   labelled as the pasted file's.

---

### User Story 5 - Callsigns as Scrabble tiles (Priority: P3)

On a Scrabble contest's leaderboards, callsigns can be shown as rows of letter tiles, each with its
value, like the club site's 2026 league table.

**Why this priority**: A nice touch, but not needed to run the game.

**Independent Test**: Turn on tiles for a contest's leaderboard and check the callsigns show as tiles
with values. Check that screen readers read the callsign once, as text, and that the tiles work at
phone width and in both themes.

**Acceptance Scenarios**:

1. **Given** a leaderboard with tiles turned on, **When** it is shown, **Then** each callsign is a row
   of tiles with each letter's value from the contest's table, and the callsign still links to its
   QRZ page.
2. **Given** a screen reader, **When** it reaches the callsign, **Then** it reads the callsign once,
   not letter by letter with the values.

---

### Edge Cases

- **Lower case and spacing in the log**: callsigns are scored after normalisation (upper case, no
  spaces), so `k1abc` scores 13.
- **Characters outside the table**: letters missing from the table (if the organiser allows a partial
  table) and any other character score 0. They are listed in the explanation as "not scored".
- **Contacts worth 0**: a contact with no scoring characters scores 0 and never counts as the
  month's best. A month with only 0-point contacts scores nothing, as in 2026.
- **Two contacts tie for a month's best**: the score is the same either way. The explanation names
  the earlier contact.
- **A contact exactly at a period boundary**: it belongs to the period containing its time. The
  period's end is exclusive, as elsewhere.
- **Bonus windows and seconds**: rules match on the contact's UTC time to the minute. A contact
  logged at 13:37:59 matches "13:37".
- **An amendment after some periods are revealed**: revealed periods' rules can't change; only
  unrevealed periods can be amended, through the audited path.
- **Uploads after the reveal**: a period's rules are revealed only when uploads for it have closed,
  so no contact can be added once its window is known. In the Scrabble presets, every month stays
  open until the contest's uploads close, as in 2026, and all bonuses are revealed together then
  (owner decision 2026-12-05, Q2). A contest whose periods close separately reveals each period at
  its own close.
- **Inferring a window from scores**: because scores show bonuses live and a month's score is one
  contact, an entrant can sometimes work out that a triple happened at a given time. This is accepted
  as part of the game, as in 2026 (Q1).
- **The rule pool can't fill a period**: the draw stops with a clear message naming the period and
  the constraint that failed. It never writes a partial result.
- **Playground and upload preview**: browser-side scoring never sees the installation's hidden
  rules. The upload preview says "secret bonuses may add to these scores".
- **A rule that matches every contact** (for example "minute 0 to 59"): validation warns that a
  bonus covers the whole period.

## Requirements *(mandatory)*

### Functional Requirements

**Letter-value points**

- **FR-001**: A contest MUST be able to give each credit points computed from a callsign field
  (`call` or `baseCall`) using a value table that the file defines. The table maps single letters
  and, optionally, digits to whole-number values from 0 to 100. Digits may instead be set to score
  their face value.
- **FR-002**: The table MUST say whether letters it omits score 0 or make the file invalid; the
  default is that every letter A–Z must be listed. Characters that aren't letters or digits MUST
  score 0.
- **FR-003**: Letter-value points MUST combine with existing multipliers, aggregates, leaderboards
  and explanations exactly as fixed points do. An explanation MUST show each character's value and
  the total ("K 5 + 1 1 + A 1 + B 3 + C 3 = 13").
- **FR-004**: The rules page MUST describe letter-value points in plain words, with the table grouped
  by value and a worked example generated from it.

**Secret bonuses**

- **FR-005**: A contest MUST be able to mark bonus multipliers as secret, per period or for the whole
  contest. A secret multiplier has the same settings as a public one (condition, ×2 to ×10, label),
  plus a plain description for the reveal.
- **FR-006**: The public part of a contest with secret multipliers MUST declare that they exist,
  which multipliers they can apply, whether they stack, and when each period's rules are revealed.
  The rules page MUST say this.
- **FR-007**: Each set of secret rules MUST have a secret random value (salt), generated from a
  secure random source by the site's organiser tooling when the rules are drawn or sealed. The
  contest's public rules MUST carry a fingerprint computed from the rules and the salt. The site
  MUST store the rules and salt privately when the contest is registered, after checking them
  against the fingerprint. When the contest is published, the fingerprint is published and frozen
  with the rest of the rules.

  The salt MUST stop anyone guessing the rules from the fingerprint.
- **FR-008**: Before a period's reveal, no public page, API response, explanation, export, upload
  preview or public backup MUST contain or describe that period's secret rules or the salt.
  Organiser tooling and the admin views MUST show them.
- **FR-009**: Scoring MUST apply secret multipliers on the server exactly as public ones, so results
  are the same whether a rule is secret or not. Scores and leaderboards MUST include secret bonuses
  as soon as they are earned. Before the reveal, an explanation MUST show that a secret bonus
  applied and its multiplier, without the rule (Q1).
- **FR-010**: Each period's secret rules and salt MUST be revealed automatically when that period's
  uploads close. That is the period's own close if it has one, otherwise the contest's, so a
  contest with one upload close reveals every period together at the end (Q2). Once revealed, the rules page, explanations and results MUST show them and which
  contacts they applied to. A verifier (a public page and an open-source command) MUST recompute the
  fingerprint from the revealed rules and salt and say whether it matches.
- **FR-011**: Secret rules MAY be amended before their reveal only through the existing audited
  amendment. The changelog MUST record that the secret bonuses changed and the old and new
  fingerprints, but not the rules until they are revealed. Revealed rules MUST NOT be amended.
- **FR-012**: The rules document hash that freezes a published contest (Constitution V) MUST cover
  the secret rules through their fingerprint, so a published contest's secret rules can't change
  silently.

**Bonus rule pool and draw**

- **FR-013**: The engine MUST ship a curated pool of bonus rule templates. Each template has:
  - an id;
  - settings with allowed ranges;
  - a plain description;
  - a check that tells whether the rule can occur in a given period;
  - an estimate of the share of the period it covers.

  The pool MUST include at least these 12 kinds:

  | Template kind | Example |
  |---|---|
  | fixed minute every day | 13:37 |
  | fixed minute on a weekday | Thursday 11:11 |
  | whole hour | 12:00 to 12:59 |
  | hour on a weekday | Friday 17:00 to 17:59 |
  | day of the month | the 14th |
  | nth weekday of the month | the first Monday |
  | last day of the month | — |
  | Friday the 13th | — |
  | minute of the hour in a set | 3, 7, 11 |
  | minute of the hour divisible by n | — |
  | themed date | Halloween, the longest day, Christmas Eve, New Year's Day |
  | band or mode | contacts on 6m; contacts made by CW |

- **FR-014**: An organiser command MUST draw secret rules for a contest's periods from the pool, with:
  - a draw specification (how many rules of each multiplier per period);
  - a seed (given by the organiser, or generated and printed);
  - optional excluded templates.

  The same contest, pool version, specification and seed MUST give the same rules. The draw MUST
  only choose rules that can occur in their period, MUST NOT reuse an identical rule within the
  contest, and SHOULD spread template kinds so the same kind isn't used in consecutive periods.
- **FR-015**: The organiser MUST be able to list the pool, preview a draw without saving it, redraw
  one period, and edit drawn rules by hand before the contest is published.
- **FR-016**: Drawn or hand-written secret rules for an unpublished or open contest MUST be kept in
  installation data (the organiser's private files or the site's database), never in a file under
  version control in the public repository. The protection works in three places:
  - **the contest file**: it can hold only fingerprints, so the schema refuses a rule placed in it;
  - **the admin tooling**: it MUST refuse to read or write a secrets file at a path git doesn't
    ignore, and validation MUST warn about one;
  - **the test suite**: it MUST fail if git tracks any secrets file outside synthetic test
    fixtures.

**Presets, documentation and tools**

- **FR-017**: The scheme library MUST include **scrabble-2026**. It reproduces the 2026 game with
  all 22 bonuses public (the game is over):
  - letter values on the full logged call;
  - eleven monthly periods, each scored by its single best contact;
  - a year table that adds up the months;
  - per-month ×2 and ×3 bonuses, with only the largest applying;
  - joint places for equal scores.

  It MUST have a synthetic fixture log and golden results.
- **FR-018**: The scheme library MUST include a Scrabble template for future years. It is the same
  game, with secret bonuses to be drawn (FR-014). As in 2026, uploads for every month stay open until
  the contest's uploads close, when all the bonuses are revealed together (Q2).
- **FR-019**: The rules reference, the JSON Schema, the vocabulary file and `rules-for-agents.md`
  (with a recipe row "Callsign Scrabble") MUST document letter-value points, secret bonuses and the
  draw.
- **FR-020**: The rules playground MUST support letter-value points and, when someone also pastes a
  secrets file, check it against the contest's fingerprints and score with it. The upload preview
  MUST score letter values and state that secret bonuses may apply.
- **FR-021**: A leaderboard MAY show callsigns as letter tiles with values from the contest's table
  (User Story 5), with the callsign available to assistive technology as plain text.
- **FR-022**: These primitives MUST come with an ADR, tests written before the code, and a schema and
  engine version bump. Every existing historical preset MUST still score to its golden results
  unchanged.

### Key Entities

- **Letter value table**: The value of each letter (and optionally digit) for a contest; whether
  digits score face value; whether omitted letters are allowed. Belongs to the contest's points
  settings.
- **Secret bonus rule**: A multiplier rule (condition, multiplier, label, plain description) whose
  details are hidden until its period's reveal. Belongs to a period or the whole contest.
- **Secret commitment**: For a published contest, the fingerprint of each period's secret rules and
  the secret salt, with the reveal time and whether it has happened. The fingerprint is public; the
  salt and rules are private until the reveal.
- **Bonus rule template**: A pool entry with a kind, settings ranges, a description pattern, an
  "occurs in this period" check and a coverage estimate. Versioned with the engine.
- **Draw**: A record of one run of the draw command: contest, pool version, specification, seed and
  the rules chosen per period. Kept with the installation's private data so the organiser can
  reproduce it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For all 480,960 minutes from 1 January to 30 November 2026, the scrabble-2026 preset
  gives the same multiplier as the 2026 calculator: 100% agreement.
- **SC-002**: For a corpus of at least 1,000 callsigns, including portable, mobile, prefixed and
  numeric-suffix forms, letter-value points equal the 2026 scoring for every callsign.
- **SC-003**: An organiser can set up a new year's Scrabble contest from the template, with a fresh
  set of drawn secret bonuses, in under 15 minutes and without writing any bonus rule by hand.
- **SC-004**: Before a reveal, an automated sweep of every public page, API response, export and
  public backup of a test installation finds no secret rule detail or salt. After the reveal, the
  verifier confirms the fingerprint for 100% of periods.
- **SC-005**: Re-running a draw with the same seed produces identical rules 100% of the time. Across
  100 seeded draws for a 12-month year, no drawn rule fails to occur in its period.
- **SC-006**: Every existing historical preset still scores to its golden results, and the full test
  suite, typecheck, lint and build pass.
- **SC-007**: An entrant reading a Scrabble contest's rules page can work out the value of any
  callsign without help. Checked by working the page's example and three others by hand.

## Assumptions

- **Which callsign is scored**: the 2026 game scored the full logged call (`G4ABC/P` includes the P)
  and the preset reproduces that. Other games can choose the base callsign.
- **Monthly best**: the 2026 "best single contact per month" is expressed with the existing
  "best one per period" total. Duplicates therefore don't matter for Scrabble, and no "count once
  per" rule beyond the period is needed.
- **Ties**: equal scores share a place, as on the 2026 league table, using the existing tie-break
  settings.
- **Times are UTC**, as everywhere in Worked All. The 2026 calculator used the logged QSO time, which
  is UTC in ADIF.
- **Feature 011's machinery is reused**: the Bingo seed's secure generation, private storage,
  fingerprint, automatic reveal and verifier are the model for the secret-rules commitment and are
  reused where possible.
- **Organisers who enter** their own contest could see the secret rules. That is the same as 2026,
  where the rules were set in advance by the organiser. Hiding the rules from organisers is out of
  scope.
- **SWL entry** isn't offered (decision D12). The 2026 rule that shared callsigns don't count, while
  short contest calls credit their operator, is handled by existing operator-credit rules.
- **Out of scope**:
  - word-forming or dictionary games, which would be a separate app like War Machines;
  - the 2026 DX-cluster "top Scrabble spots" feed (`ScrabbleCluster`), a possible follow-up;
  - importing the real 2026 entrants' logs: past results come in through the history archive's
    published tables, not re-scoring.
- **Dependencies**: features 002 (rules engine), 005 (upload and preview), 007 (results and reveal
  timing), 010 (playground), 011 (segment rules and the Bingo commit-and-reveal), 012 (scheme
  library), 021 (club look, for tiles) and 022 (rules reference and docs generation, in progress).
