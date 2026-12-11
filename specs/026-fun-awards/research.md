# Research: Unofficial Fun Awards and Certificates (026)

Each decision follows the same layout: Decision, Rationale, Alternatives considered.

## R1. Where fun awards are worked out

- **Decision**: a new pure module in the rules engine, `packages/rules-engine/src/fun/`, with one
  entry point: `funAwards(cc, entrants, kinds)`.
  - **Input**: the compiled contest and the kinds wanted. For each entrant: player id, callsign,
    the contacts that count (R2) and their candidate credits.
  - **Output**: for each kind, either the ranked measures with the winner(s) and runner-up(s), or
    the reason it isn't given.
  - **Runs from**: the worker's results code, through the organiser's commands only (R6).
- **Rationale**:
  - Constitution IV wants results computed by the pure, deterministic engine from stored contacts,
    the rules snapshot and versioned reference data.
  - The engine already derives every value the awards need, through the field registry
    (`registry/fields.ts`): `country`, `countryName`, `cqZone`, `distanceKm` with
    `distanceApprox`, `grid4`, `iota`, `isMember`, `txPower`, `band`, `mode`. It also derives each
    credit's `multiplierLabel` (bonuses) and points (letter values, 023).
- **The one engine addition**: `enrichQso` derives only the fields the contest's rules need
  (`cc.needs`). The engine gains `enrichFields(cc, eq, names)`, which runs the same `Enricher` for
  extra field names. It's pure, and existing callers are unchanged.
- **Alternatives considered**:
  - **Compute in the worker from raw columns:** this would duplicate the country lookup and
    distance code, against constitution VI and IV.
  - **Read the old service's figures:** not authoritative, and absent for future contests.

## R2. Which contacts and entrants count

- **Decision**:
  - **Contacts**: an entrant's stored contacts in the contest window that no contact exclusion
    removes, which covers judges' disallowances (005, 007). This is the same query as
    `rebuildEntrant`. Of those, only contacts that give at least one candidate credit on some board
    count, meaning they meet the contest's contact rules. A contact counts once, whatever number of
    boards it scores on.
  - **Entrants**: those with a row in the revision's final table (`result_rows`) and no active
    whole-contest disqualification. A disqualification from one board doesn't remove the entrant.
- **Rationale**: the spec says "the contest's stored contacts that count after judges' adjustments,
  of entrants with a final score who aren't disqualified" (FR-003). The Grinder's 18,534 (M0IEP) is
  every logged contact in 2026, and every stored contact gave a credit in the 025 rehearsal (81,526
  credits for 41,132 contacts), so the reference figures and this rule agree.
- **Alternatives considered**:
  - **Count credits rather than contacts:** a contact would count twice, once for its month and
    once for the year.
  - **Count all stored contacts:** contacts outside the contest's rules would count.

## R3. Each award's measure, data and "not given" rule

All days and hours are in UTC. A kind is **not given** when its data rule fails, or when no entrant
has a measure above zero (FR-006).

| Kind id | Measure | Compared on | Data rule (else not given) |
|---|---|---|---|
| `grinder` | contacts that count | integer | always |
| `sniper` | among entrants with the most scoring periods, fewest contacts (lowest wins) | integer | the contest has a board with periods (such as months) |
| `long-hauler` | the longest contact's `distanceKm`, where `distanceApprox` is false | whole km | some contact has a distance from two locators |
| `globetrotter` | distinct `country` (the country file's primary prefix) | integer | the reference data places some contact |
| `never-off-air` | distinct UTC dates | integer | always |
| `lucky-charm` | the share of contacts with a credit carrying a `multiplierLabel`; at least 20 contacts | whole percent | the contest has bonus multipliers |
| `night-owl` | contacts at 00:00–04:59 | integer | always |
| `marathon` | the most contacts in one UTC date | integer | always |
| `iron-streak` | the longest run of consecutive UTC dates with a contact | integer | always |
| `band-hopper` | distinct `band` | integer | always |
| `mode-master` | distinct normalised mode (the kit's `normalizeMode`: FT8, FT4, SSB, CW are each a mode) | integer | always |
| `zone-ranger` | distinct `cqZone` | integer | the reference data places some contact |
| `grid-collector` | distinct `grid4` (upper case) | integer | some contact has a locator |
| `island-hopper` | distinct `iota` | integer | some contact has an IOTA reference |
| `miles-per-watt` | the best contact's `distanceKm` / `txPower` (two-locator distance, power above 0) | whole km/W | some contact has both |
| `club-spirit` | contacts where `isMember` is true and the worked base callsign isn't the entrant's own | integer | the contest's reference data has a members list |
| `wordsmith` | the best single credit's points on a board scored by letter values, bonus included | integer | the contest has a letter-value board |

- **A scoring period**, for the Sniper, is a period of any periodic board in which the entrant has a
  counting contact.
- **Wordsmith includes the bonus.** The 2026 export's per-contact score already includes it: OH2XO,
  worth 16 letter points, is 48 on a treble. Its 135 for M0IEP is a single contact's credited points.
- **Mode Master uses the kit's normalised mode**, which already names FT8 and FT4 as separate modes,
  as the 2026 export does. The real-data test checks the result against 7 for M9VGP and M0PBZ.
- **Distance uses locators only.** Distances estimated from country centres are left out (FR-013).
  Both 2026 reference winners' contacts have locators at both ends: G4ZAM's 19,159 km to ZL4OL
  (RE54GG from IO91CO) and 2E0LMI's ZL4AS at 10 W (RE43VT). In the export, 25,716 of 41,153
  contacts carry the worked station's locator.
- **Rationale**: these definitions reproduce the six owner examples exactly from the 2026 export
  (checked 2026-12-11) and give clear winners for the other eleven.

## R4. Ties, runners-up and figure lines

- **Decision**:
  - **Ties:** entrants are compared on the rounded value the figure line shows (the "Compared on"
    column), so a tie is exactly what readers see. Equal values are joint winners (FR-005).
  - **Runners-up:** the entrant(s) on the next distinct value.
  - **Order:** within a value, entrants are listed by callsign. This is a documented stable key
    (constitution IV), and only the listing order depends on it.
  - **Figure lines:** made from the winner's measure and a little detail, with English thousands
    separators, and stored with the result so they never change. Templates: "{n} QSOs";
    "{periods} scoring months from just {n} QSOs" (or "periods" when the periods aren't months);
    "{km} km to {countryName}" (just "{km} km" if the country is unknown); "{n} countries worked";
    "QSOs on {n} different days"; "{p}% of QSOs on a bonus"; "{n} QSOs between midnight and 5 am";
    "{n} QSOs on {d Month}"; "{n} days on air in a row"; "{n} bands"; "{n} modes"; "{n} CQ zones";
    "{n} grid squares"; "{n} islands"; "{n} km per watt"; "{n} QSOs with club members";
    "{n} points from one QSO".
- **Alternatives considered**:
  - **A tie-break (earliest to reach it):** the owner chose shared awards.
  - **Comparing unrounded distances:** it would pick a winner by metres nobody can see.

## R5. Storage

- **Decision**: migration `0013_fun_awards.sql` (see [data-model.md](data-model.md)) does three
  things:
  - adds `fun_award_settings` (one row per contest: on or off, the kinds left out, who, when, why);
  - adds `fun_award_results` (per revision, per kind, per winner: the measure, the figure line and
    the detail);
  - rebuilds `certificates` so `kind` also allows `'fun'`, with `award_id` holding the kind id and
    `place` 1. This uses the same new-table, copy and rename pattern as `0010_organisers.sql`.
  Runners-up and "not given" reasons appear only in the preview; they aren't stored.
- **Rationale**:
  - The results follow the 007 pattern: rows written per revision before publishing, and
    permanent (constitution V).
  - Fun certificates share the `certificates` table, so one verification route, the 12-character
    random references and supersession by revision all work unchanged (FR-009).
- **Alternatives considered**:
  - **A separate `fun_certificates` table:** verification would have to look in two places, and
    reference uniqueness would span two tables.
  - **Storing fun certificates as `kind = 'award'`:** the verification page would call them official.

## R6. When they're worked out, and the front doors

- **Decision**:
  - **Working out:** fun awards are worked out only on the organiser's computer, in the same
    commands that rebuild and finalise contests: `results fun` (preview and settings) and
    `results finalise` / `results correct`, through `buildRevision`.
  - **Organiser page:** the contest page (024) shows whether fun awards are on and which kinds are
    left out, read-only, with the command to run. It doesn't preview or change them.
  - **Requests:** no Worker request works fun awards out.
- **Rationale**:
  - The free plan allows 10 ms of CPU a request. Enriching 41,000 contacts can't fit, which is why
    024 already sends finalising to the command line (`OrganiserContest.tsx`).
  - The 025 dry run enriched and scored the same 41,153 contacts in about a second in Node.
- **Alternatives considered**:
  - **Preview in the organiser page:** too heavy for a request.
  - **Pre-computing on every upload:** writes on every upload for something read once a year.

## R7. Settings

- **Decision**: `npm run admin -- results fun <contest> on|off [--leave-out k1,k2] --reason "…"`.
  - **Allowed when:** the contest isn't final. It writes or replaces the settings row plus one
    `results.fun` audit row.
  - **Defaults:** with no row, fun awards are off.
  - **For a final contest:** the command is refused. A correction (`results correct`) recomputes
    the fun awards with the settings the contest was finalised with. That picks up disallowed
    contacts and other corrections (US2, scenario 4).
- **Rationale**: the spec says opt-in per contest, with an audited reason (FR-001), and that a
  final contest changes only through a correction (US5, scenario 3).
- **Alternatives considered**: letting settings change on a final contest and take effect at the
  next correction. That contradicts US5's third scenario.

## R8. Certificates and the print-all page

- **Decision**:
  - **Single certificate:** the existing certificate page (`Certificate.tsx`, `/certificates/:ref`)
    gains a fun variant. It shows the award's label, the callsign, the figure line, the contest,
    the results date, a prominent "Unofficial" and "Joint" where shared. It uses the dark-green
    card with the gold label, in the club's look (021), and prints on A4 landscape.
  - **Print-all page:** a new public page, `/contests/:id/fun-certificates`, prints every current
    fun certificate, one per page (`break-after: page`).
  - **Visibility:** fun certificates are public, like award certificates. Participation
    certificates stay private to their entrant.
  - **Verification:** `/verify/:ref` shows "Unofficial fun award" with the label and figure line,
    and the existing earlier-revision message.
- **Rationale**: the spec's FR-009 and FR-010. Reusing the page keeps one print stylesheet.
- **Alternatives considered**:
  - **A PDF made on the server:** there's no PDF engine on the free plan, and the 007 certificates
    are print-styled HTML.
  - **Organiser-only print-all:** the certificates are public anyway, and a public page needs no
    sign-in at the dinner.

## R9. Results tab

- **Decision**:
  - **The section:** `GET /api/v1/contests/:id/results` (and `/results/revisions/:n`) gains a
    `funAwards` array for the revision. `Results.tsx` shows it as a "Fun awards" section after the
    official podiums, using the owner's card design.
  - **Layout:** a grid of cards, one column below 600 px, with the note "Unofficial: for fun; these
    don't affect the results."
  - **Before final:** nothing is shown, and the API includes nothing (FR-011).
- **Rationale**: the results response is already per revision and cached by score version, so it
  costs no extra read on the hot path.

## R10. Checking against the 2026 reference

- **Decision**:
  - **Synthetic tests:** a small Scrabble fixture in the worker tests covers every kind's measure,
    data rule, tie and figure.
  - **Real-data test:** `scripts/admin/fun.real-data.node.test.ts` is skipped unless
    `data/private/scrabble-2026` exists. It runs the preview after a local re-run and compares each
    kind with `data/private/scrabble-2026/fun-reference.json`, a table of the 17 reference winners
    and figures written from the club's export. That file is never committed.
  - **Explained differences:** any kind that differs is listed in this file, under "Differences
    from the reference", before the live finalisation (SC-002).
- **Rationale**: this follows the 025 pattern (147 of 147 against `league.json`).

## R11. Write cost

- **Decision**:
  - **The cost:** fun awards add about 17 to 25 result rows and about the same number of
    certificates per revision, under 100 rows written in all, inside `writeRevision`'s existing
    batches. A preview writes nothing.
  - **Reads:** working the awards out reads the contest's contacts once, which the finalise path
    already does through the award preview. The organiser's command reads about 41,000 rows, well
    inside the 5 million reads a day.
- **Rationale**: FR-016 and constitution I.

## R12. Constitution

- **Decision**: PATCH 1.1.1 → 1.1.2, amending Principle III. Unofficial awards, which change no
  score, place or official award, may be chosen per contest by an audited organiser setting
  outside the rules document. They are still computed by the engine from stored contacts and
  reference data (Principle IV) and kept with the results revision (Principle V). Owner decision
  2026-12-11 (spec 026, Q1 = A). ADR-0027 records the design.
- **Rationale**: a clarification of what "awards" means in Principle III, not a new principle.

## R13. Certificate themes (owner request 2026-12-11)

- **Decision**:
  - **Choosing the theme:** a pure function, `certificateTheme(contest)` in
    `apps/worker/src/public/theme.ts`, picks the theme from the frozen rules document. The first
    match wins:
    1. `tiles`: the contest's or a segment's points use `letterValues`. The leaderboards' `tilesOf`
       also needs the board's `callsignTiles` flag, which a certificate doesn't have, so the test
       is the plain letter-values check. The theme carries the letter table.
    2. `bingo`: the contest has a bingo section or a bingo board (011).
    3. `outdoors`: a dimension or condition names `potaRef`, `sotaRef` or `wwffRef` (016).
    4. `distance`: a board's points use `distanceKm`.
    5. `classic`: anything else.
  - **Where it's used:** the certificate response (`/certificates/:ref`, and so each entry of the
    print-all list) carries `theme`, plus the tile values for `tiles`. The verification page
    shows text only, so it carries no theme. `Certificate.tsx` renders
    the theme with CSS and inline SVG ornaments; there are no image files and no external requests.
  - **The designs:**
    - **tiles:** the callsign as large cream letter tiles with their values, reusing
      `CallsignTiles`. The border is a wooden tile rack, and scattered tiles in the corners spell
      the award ("WIN", "FUN"). A fun certificate's label is also set in tiles.
    - **bingo:** a 5×5 card grid watermark with a few stamped squares, and the callsign in a
      bingo-ball circle.
    - **outdoors:** a skyline of hills, a summit flag and trees along the foot, in the club's green.
    - **distance:** a faint globe graticule with a great-circle arc between two dots.
    - **classic:** the existing 007 design.
  - **Applies to:** official, participation and fun certificates alike. "Unofficial" keeps its
    ribbon on every theme.
- **Rationale**:
  - The owner asked that "the certificate designs match the theme of the contest", for example
    Scrabble tiles.
  - Working the theme out from the rules keeps Principle III: no contest is named in code, and a
    future letter-value or bingo contest gets its theme automatically.
  - Using CSS and SVG keeps printing reliable, and the 007 certificates are already print-styled
    HTML.
- **Alternatives considered**:
  - **A theme field in the rules document:** it can't be added to Scrabble 2026's frozen rules,
    and the rules already say what kind of game it is.
  - **Raster artwork:** it would add bundle weight and print poorly.
  - **Copying a board game's look exactly:** no logo or wordmark is used (FR-019). Plain letter
    tiles are generic, and the club already uses them on leaderboards (023).

## Differences from the reference

The real-data test was run on 2026-12-11 (`scripts/admin/fun.real-data.node.test.ts`). It gave 16
of 17 kinds, and 12 of 17 winners matched the reference. **SC-002's "at least 15" is not met.**
Every difference has a cause in the data, not in the measures:

| Kind | Site | Reference | Cause |
|---|---|---|---|
| The Long Hauler | G4ZAM and M9WHQ, joint, 19,154 km | G4ZAM, 19,159 km | Both contacts are nearly antipodal (UK to New Zealand), where moving a few km barely changes the distance. From the locators' centres, both round to 19,154 km. The old service used its own coordinates and put them 2 km apart. |
| Mode Master | M0KYB, M0PBZ, M9VGP on 7 | the same, plus M0IEP | The old service counted "~", a junk mode on 3 of M0IEP's contacts, as a seventh mode. The kit's mode normalisation leaves it out, so M0IEP has 6. The site is right. |
| Zone Ranger | M0KYB, 39 | 2E0LMI, 41 | The logs carry no `CQZ` field (0 of 41,153 contacts). The site takes zones from the country file, by prefix and the file's exceptions; the old service used its own per-callsign lookup. |
| Island Hopper | not given | M0KYB, 164 | The exported logs carry no `IOTA` field (0 of 41,153). The old service added IOTA references from its own lookup. The site has no IOTA data for these contacts. |
| Miles per Watt | M0PBZ, 1,121 km/W | 2E0LMI, 1,844 km/W | 2E0LMI's log has no `MY_GRIDSQUARE`, so none of their contacts has a two-locator distance (FR-013). The old service used a home location. |

The minor figure differences on matching winners have the same causes. For example, the Grinder
has 18,519 against 18,534 because 15 contacts were refused or duplicates in 025, and the
Globetrotter has 243 against 240 because of country-file entities.

**Decision needed from the owner before the live finalisation**:
- **Accept:** keep the differences, as they come from the logs, and record SC-002 as met with
  explanations.
- **Change the rules:** for example, let distance awards use the entrant's country centre when
  their own locator is missing. This contradicts FR-013 and makes the distance imprecise.
