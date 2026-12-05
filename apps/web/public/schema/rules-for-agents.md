# Writing Worked All contest rules: a guide for AI assistants

This guide is for an AI assistant helping a club organiser write or check a Worked All contest. It
is also useful to people. Read it with the rules reference and the machine-readable files; all are
listed in `/llms.txt` on any Worked All site.

## What a contest is

A contest is one JSON file in the `worked-all/contest@1` format. The rules engine:
- checks the file;
- scores every entrant's uploaded log with it;
- writes the contest's rules page from it.

The file is the whole contest; no code changes. Every setting is described in the rules reference
(`/rules-reference`, or `docs/rules-reference.md` in the repository) and in the JSON Schema
(`/schema/contest@1.schema.json`). Every name a rule may use (fields, operators, callsign patterns,
classifications, score kinds, bonus kinds and tie-breaks) is in the vocabulary
(`/schema/registry@1.json`).

## The workflow

1. **Start from the nearest preset.** In the repository:
   ```sh
   npm run admin -- contest new --from <preset> --id <new-id> --year <yyyy> --title "<title>"
   ```
   This copies the preset, moves its dates to the new year and writes it to
   `data/private/contests/<new-id>.json` (git-ignored; use `--out <file>` for another place). The
   presets are in `contests/presets/`; the recipes below say which to use. You can also write the
   file by hand.
2. **Edit the file.** Add `"$schema": "/schema/contest@1.schema.json"` (or the repository path
   `contests/schema/contest@1.schema.json`) so an editor checks it as you type.
3. **Validate it** with the engine (authoritative):
   ```sh
   npm run contest -- validate <file>
   ```
   Every problem is printed with a code, the JSON path to the setting, and the reason, often with
   "did you mean …". Fix each and run it again until it says the file is valid.
   Steps 4 to 6 read a local copy of the site's database. Create it once with
   `npm run dev -- --setup-only` (it applies the migrations and loads the country file and lists).
4. **Check it against the installation's lists.** References to lists the installation doesn't
   have are reported:
   ```sh
   npm run admin -- contest check <file>
   ```
5. **Preview the scores** with real logs; this writes nothing:
   ```sh
   npm run admin -- contest preview <file> --logs <folder of .adi files>
   ```
6. **Read the rules page** the engine writes, and check it says what the organiser means:
   ```sh
   npm run admin -- contest rules <file>
   ```
7. **Or do steps 2 to 6 in the browser** with the rules playground (`/playground`): paste the file,
   see the rules page and errors, and score logs locally.
8. **Register it as a draft, then publish it:**
   ```sh
   npm run admin -- contest draft <file> --reason "<why>"
   npm run admin -- contest publish <id> --reason "<why>"
   ```

## Rules that matter

- **id:** lower-case letters, digits and hyphens, up to 48 characters, and permanent: it's in the
  contest's web address.
- **Only listed names:** a field, operator, pattern or classification not in the vocabulary (or
  defined in the file's own `dimensions`, `customFields` or `entry.declarations`) is refused.
- **Custom names:** custom fields are referred to as `custom.<id>`, declarations as
  `declaration.<id>`.
- **Times:** all times are UTC, in RFC 3339 (`2027-01-01T00:00:00Z`). `period.end` is exclusive:
  a contact at exactly that moment doesn't count.
- **Published rules are frozen.** Once a contest is published, change it only with an audited
  amendment:
  ```sh
  npm run admin -- contest amend <id> <file> --reason "<why>"
  ```
  Never edit a published contest's file in place.
- **Conditions** have the shape `{ "<field>": { "<operator>": operand } }`, combined with `all`,
  `any` and `not`. Several fields in one object must all match. A test on a field the contact
  doesn't have is false, even `ne`: use `not` or `absent` to match missing values.
- **Leaderboard and period contact rules add to the contest's:** a contact must pass both.
- **CW only** is `{ "mode": { "eq": "CW" } }`; all voice modes together is
  `{ "modeGroup": { "eq": "VOICE" } }`. Repeater contacts have `propPath` (or `propMode`) `"RPT"`;
  contacts with no PROP_MODE have `propPath` `"DIRECT"`.
- **Entrant-supplied values:** for a value the entrant types, define a custom field and collect
  `custom.<id>`; give the same list as the custom field's `validSet` and the `entity.validSet`.
- **Optional parts:** `awards`, `awardPolicy`, `bonuses`, `dimensions`, `customFields`, `ranking`
  and `text` can be left out.
- **Lists:** counties, parishes, members and other lists are separate files (`list@1`) that the
  installation imports. A contest names a list with `inList`, a `validSet` of `{ "list": "<name>" }`,
  or a `workedList` bonus.
- **No personal data:** use synthetic callsigns in examples and tests. Never put an entrant's real
  log into a contest file.

## Reading a refusal

```text
✗ /leaderboards/0/contacts/where/mde  UNKNOWN_FIELD  "mde" isn't a field rules can use (did you mean "mode"?)
```

- The path (`/leaderboards/0/contacts/where/mde`) points at the setting.
- The code (`UNKNOWN_FIELD`) says what kind of problem it is.
- The reason says what to do.
- Warnings (`!`) don't stop the file; errors (`✗`) do.

## Recipes: which preset to start from

| The organiser wants… | Start from | Key settings (as in the preset) |
|---|---|---|
| Countries of a continent, per band and mode group | `wae-2027` (Worked All Europe) | `entity.of: "country"`, `validSet: { "countryFile": { "continent": "EU" } }`, `countOncePer: ["entity","band","modeGroup"]` |
| UK counties the entrant names, by period, with power categories | `wac-2015` (Worked All Counties) | `customFields` (county), `entity.of: "custom.county"`, `validSet.list`, `period.segments`, `entry.declarations` |
| Locator squares from a list, or world fields | `ukei-2018` or `fields-2028` | `entity.of: "grid4"` with `validSet.list` / `"grid2"` with `validSet.values` |
| Any squares worked | `was-2023` (Worked All Squares) | `entity.of: "grid4"`, no `validSet` |
| Club members worked, per mode, band group and day | `wam-2022` (Worked All Members) | `entity.of: "baseCall"`, `validSet.list: "members"`, `contacts.where: { "isMember": { "eq": true } }`, `dimensions` |
| Places entrants name, with points for direct contacts and activations | `wapa-2023` (Worked All Parishes) | `customFields` (parish, activation), `entity.of: "custom.parish"`, `points.multipliers` |
| Postcode areas the entrant names | `wapc-2017` | `customFields` (postcode), `entity.of: "custom.postcode"`, `period.segments` |
| Prefixes, or prefix initials | `wap-2020` / `wap-2019` | `entity.of: "prefix"` / `"prefixInitial"` with `validSet.builtin` |
| Parks, summits, or both | `parks-2028`, `summits-2028`, `parks-peaks-2028` | `entity.of: "potaRef"` / `"sotaRef"`; for both, a `firstOf` classification and an `eachValue` bonus |
| Satellites | `satellites-2028` | `entity.of: "satName"` |
| Special-event stations | `special-events-2028` | `contacts.where` with `{ "call": { "matches": "specialEventCall" } }` |
| Distance | `kilometre-2028` | `points.value: { "fn": "distanceKm" }`, both locators `present` |
| A different challenge each month, with a year table | `monthly-2028` | `period.segments[].rules`, a leaderboard with `aggregate: { "kind": "segments" }` and one per `segment` |
| A ladder of monthly net contacts | `net-ladder-2028` | `countOncePer: ["entity","segment"]`, a condition on weekday and hour |
| Callsign Bingo | `bingo-2028` | `bingo`, `aggregate.kind: "bingo"`, a `firstToComplete` bonus |
| Letters A to Z, or zones, per band, with completion bonuses | `alphabet-2028`, `zones-2028` | `validSet.values`, `countOncePer: ["entity","band"]`, `completeSet` bonuses |

When nothing fits, combine parts: the reference shows each section's settings, with an example from
a preset.
