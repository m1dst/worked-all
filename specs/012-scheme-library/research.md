# Research: Scheme Library (012)

## R1. `suffixLetter`: the last letter of the worked callsign's suffix

- **Decision:** a new field in the registry's "worked" group, of type string:
  1. Take radio-kit's `baseCallsign` of the worked call. It drops /P, /M, /MM, foreign prefixes
     and other designators, keeping the longest valid base segment.
  2. The suffix is the run of letters after the base call's last digit.
  3. The value is that run's last letter.
  4. When there is no base call, or no letter after the last digit, there is no value.

  The resulting failure is the existing `FIELD_MISSING`-style explanation ("couldn't be matched"),
  as for other absent fields.
- **Examples:**

  | Callsign | Base | Value |
  |---|---|---|
  | G4ABC | G4ABC | C |
  | M0KYB/P | M0KYB | B |
  | F/G4ABC | G4ABC | C |
  | GB2RS | GB2RS | S |
  | 2E0LMI | 2E0LMI | I |
  | 9A1AA | 9A1AA | A |
  | VK2IO/MM | VK2IO | O |
  | GB60ATG | GB60ATG | G |

  Calls whose suffix holds no letter after the last digit give no value. That includes
  digit-ending special calls such as "GB1900", and anything with no base call.
- **Rationale:** it reuses the shared callsign rules (constitution VI), so portable handling is
  identical everywhere. It is a pure function of the call (constitution IV).
- **Alternatives:**
  - A radio-kit `suffix()` helper: unnecessary, since the base call is already the kit's job.
  - A named pattern: patterns are predicates, not values.

## R2. Sketch features the vocabulary can't express (nearest rule)

| Preset | Sketch asks | Preset does | Said in |
|---|---|---|---|
| Parks, Summits | any of POTA, WWFF or SOTA; an activation bonus | two presets (POTA, SOTA); no activation bonus; no WWFF (owner's choice) | README, rules `text.notes`, guide |
| Fields | a bonus per continent's fields | a `completeSet` bonus for all 324 fields. The set is listed as 324 `values`, because a Maidenhead valid set isn't enumerable and `completeSet` needs members | README, notes, guide |
| Satellites | a bonus for squares via satellite | none; a note suggests a separate squares contest with `propagation.only: [SAT]` | README, notes, guide |
| Kilometre Club | an award for everyone reaching 40,075 km | an award with `places: 10` (the schema's maximum) and `minimumScore: 40075`: the ten highest scorers among those who circle the globe | README, notes, guide |
| Special-Event Hunter | "UK special events" | the engine's `specialEventCall` named pattern, with worked stations in the UK and Crown Dependencies | README, guide |

## R3. "UK and Crown Dependencies"

- **Decision:** `contacts.where: { country: { in: ['G','GM','GW','GI','GD','GU','GJ'] } }` (primary
  prefixes) for Parks, Summits and the Special-Event Hunter.
- **Fixtures:** the synthetic country file lacks GD, GU and GJ. The fixtures use G, GM, GW and GI,
  and the README notes it.
- **Alternatives:** a reference-prefix pattern (GB- for POTA, G/ for SOTA). There is no named
  pattern for it, and adding one is engine work outside FR-009.

## R4. Distance (Kilometre Club)

- **The engine:** `distanceKm` falls back to country centres when either locator is missing, and
  flags it as approximate.
- **Decision:** the spec's edge case says distance needs both locators, so the preset requires
  `grid` and `myGrid` to be present (`where: { all: [ { grid: { present: true } }, { myGrid:
  { present: true } } ] }`). A four-character locator uses the square's centre (approximate),
  which the rules page states.
- **Rules:** `entity: baseCall`, `countOncePer: [entity]`, `points: { value: { fn: 'distanceKm' } }`.
- **Fixture working:** distances in the README are computed with the haversine formula on square
  centres, by a separate script in the scratchpad, never by the engine. Each is rounded as the
  engine rounds, which the plan checks before writing the expectations.

## R5. Club Net Ladder

- **Decision:**
  - twelve monthly segments with no `rules`;
  - `contacts.where`: the worked station is a club member, and the contact is on the net (weekday
    and hour, by default Tuesday 19:00–20:59 UTC);
  - `countOncePer: [entity, segment]` with `entity: baseCall`, so each member counts once a month;
  - per-month boards (`segment`), and a "Ladder" board summing the year;
  - month-winner awards and a ladder top-3.
- **Rationale:** expressible today with no 011 per-period rules. It is a different shape from
  `monthly-2028`, which is useful as an example.

## R6. Presets appear in the tools without code

- **Finding:** `contest new` reads the presets folder; the playground's preset list and sample logs
  are globbed at build time; the golden and runtime tests glob both.
- **Only change:** tests that count presets (runtime 15 → 24, playground sources, the eligibility
  count) and the playground's "newest first" ordering expectation.
