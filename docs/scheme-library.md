# The scheme library

Ready-made, tested rules for new kinds of Worked All, from WORKED_ALL_SPEC §6. Each one validates,
scores a hand-worked set of sample logs, and has a rules page generated from its document.

To use one:
- open it in the [rules playground](playground.md) (`/playground`, or `npm run playground`), add
  the sample logs, change what you like, and download it; or
- copy it for your season with
  `npm run admin -- contest new --from <id> --id <your-id>`, then `contest check`,
  `contest preview` and `contest publish` as in [OPERATIONS.md](OPERATIONS.md).

**Before you choose:** several schemes need data that not every logger exports. Check that your
members' logs carry the fields listed, or their contacts won't count.

The two formats from 011 are here too: `monthly-2028` (a different challenge each month) and
`bingo-2028` (Callsign Bingo).

---

## Worked All Parks & Peaks (`parks-peaks-2028`)

- **Rewards:** every UK park (Parks on the Air), WWFF area and summit (Summits on the Air) worked,
  each once; and 5 points for each place you activate (operate from yourself).
- **Log fields:**
  - hunting needs `POTA_REF`, `WWFF_REF` or `SOTA_REF`;
  - activating needs `MY_POTA_REF`, `MY_WWFF_REF` or `MY_SOTA_REF`.
- **Caveats:**
  - One contact makes an activation. That is simpler than the programmes' own rules, which ask
    for more contacts.
  - Only stations in the UK and Crown Dependencies count, for activations too. This is decided by
    the callsign's country, because the rules can't read a reference's prefix.
  - A two-fer (a field listing two references) counts its first reference.
  - Logs uploaded before the site could read your own references (feature 016) count their
    activations once uploaded again.
- **Differs from the idea:** a contact carrying two references counts once, for the first in the
  order park, WWFF area, summit.
- **Build your own:** the pieces are generic. For a WWFF-only scheme, copy `parks-2028`, collect
  `wwffRef` and add an `eachValue` bonus on `myWwffRef`.

## Worked All Parks (`parks-2028`)

- **Rewards:** working stations in parks (Parks on the Air), each park once.
- **Log fields:** `POTA_REF`. A contact without one doesn't count.
- **Caveats:**
  - Only stations in the UK and Crown Dependencies count. This is decided by the callsign's
    country, because the rules can't read a park reference's prefix.
  - A two-fer (a field listing two parks) counts its first park.
- **Differs from the idea ("Parks & Peaks"):** parks only, with no activation bonus. For parks,
  WWFF areas and summits together, with a bonus for activating, use `parks-peaks-2028`.

## Worked All Summits (`summits-2028`)

- **Rewards:** working stations on summits (Summits on the Air), each summit once.
- **Log fields:** `SOTA_REF`. A contact without one doesn't count.
- **Caveats:** UK and Crown Dependencies stations only, as for parks; a two-fer counts its first
  summit.
- **Differs from the idea:** summits only, with no activation bonus. For the whole idea, use
  `parks-peaks-2028`.

## Kilometre Club (`kilometre-2028`)

- **Rewards:** distance. Each station counts once, for the kilometres between the two locators,
  with the goal of going round the world (40,075 km).
- **Log fields:** `GRIDSQUARE` (theirs) and `MY_GRIDSQUARE` (yours). A contact without both doesn't
  count.
- **Caveats:** distances run between the centres of the squares, so four-character locators give
  approximate distances. Six characters are better.
- **Differs from the idea:** an award can have at most ten places, so "Round the World" goes to the
  ten highest scorers among those who pass 40,075 km, not to everyone who does.

## Worked All Fields (`fields-2028`)

- **Rewards:** the 324 Maidenhead fields (the first two characters of a locator, such as IO), each
  once.
- **Log fields:** `GRIDSQUARE`. A contact without one doesn't count.
- **Caveats:** a 100-point bonus for all 324 fields is very hard to reach. It's there for the
  record.
- **Differs from the idea:** the idea's bonus per continent's fields can't be expressed. The scheme
  has one bonus for all 324 instead.

## Worked All Zones (`zones-2028`)

- **Rewards:** the 40 CQ zones on every band, each zone once per band, with 50 bonus points for
  each band on which all 40 are worked.
- **Log fields:** none. The zone comes from the callsign and the country file.
- **Caveats:** none.
- **Differs from the idea:** no difference.

## Worked All Satellites (`satellites-2028`)

- **Rewards:** satellites, each once.
- **Log fields:** `PROP_MODE` set to `SAT`, and `SAT_NAME`. A contact without them doesn't count.
- **Caveats:** satellite names are counted exactly as logged, so "SO-50" and "SO50" would be two
  satellites. Remind entrants to use the usual names.
- **Differs from the idea:** the idea's bonus for squares via satellite can't be counted alongside
  satellites. For that, run a separate squares contest with only satellite contacts: copy
  `ukei-2018` or `was-2023`, and add `"propagation": { "only": ["SAT"] }` to its contacts.

## GB Special-Event Hunter (`special-events-2028`)

- **Rewards:** UK special-event stations (GB followed by a digit, such as GB2RS), each callsign
  once, exactly as logged.
- **Log fields:** none.
- **Caveats:** `GB3XYZ/P` and `GB3XYZ` are different callsigns as logged, so each counts.
- **Differs from the idea:** "UK special events" means GB special-event callsigns worked in the UK
  and Crown Dependencies.

## Club Net Ladder (`net-ladder-2028`)

- **Rewards:** club members worked on the club net, each member once a month. Each month has its
  own table and winner, and the ladder adds the months up.
- **Log fields:** none. The time and the members list decide.
- **Caveats:**
  - The net is set to Tuesdays, 19:00–20:59 UTC.
  - Edit `contacts.where` (the weekday and the hours) to match your own net. The rules page then
    says so.
- **Differs from the idea:** no difference.

## Alphabet Soup (`alphabet-2028`)

- **Rewards:** the 26 letters, each the last letter of a worked callsign's suffix (G4ABC gives C,
  M0KYB/P gives B), once per band, with 26 bonus points for each completed alphabet.
- **Log fields:** none.
- **Caveats:** portable and foreign additions (/P, F/) don't change the letter.
- **Differs from the idea:** no difference. It uses the `suffixLetter` field added for it
  (ADR-0019).
