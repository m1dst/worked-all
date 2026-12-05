# Worked All contest rules reference

> Generated from the rules engine by `npm run gen:schema`. Do not edit by hand.

A Worked All contest is one JSON file in the worked-all/contest@1 format. The engine checks it, scores every upload with it and writes its rules page from it, so the file is the whole contest: there is no code to change.

A file has a few required parts (schema, id, title, period, entry, contacts, entity, countOncePer, points, aggregate, leaderboards) and some optional ones. Conditions, used in several places, are explained under "Conditions", and every name they can use is listed under "Vocabulary".

Start from the preset nearest what you want (npm run admin -- contest new --from <preset> --id <new-id>), change it, and check it with npm run contest -- validate <file>.

Machine-readable versions, in the repository and on every Worked All site: the JSON Schema (`contests/schema/contest@1.schema.json`, served at `/schema/contest@1.schema.json`), the vocabulary (`contests/schema/registry@1.json`, served at `/schema/registry@1.json`) and this reference as data (`/schema/reference@1.json`).

## Contents

- [The file](#file)
- [Dates (period)](#period)
- [Who can enter (entry)](#entry)
- [Which contacts count (contacts)](#contacts)
- [What is collected (entity)](#entity)
- [How often it counts (countOncePer)](#countonceper)
- [Points (points)](#points)
- [The score (aggregate)](#aggregate)
- [Bonuses (bonuses)](#bonuses)
- [Your own classifications (dimensions)](#dimensions)
- [Values entrants supply (customFields)](#customfields)
- [Callsign Bingo (bingo)](#bingo)
- [Leaderboards (leaderboards)](#leaderboards)
- [Awards (awards, awardPolicy)](#awards)
- [Tie-breaks (ranking)](#ranking)
- [Country file and lists (referenceData)](#referencedata)
- [Your own words (text)](#text)
- [Conditions](#conditions)
- [Vocabulary](#vocabulary)

<a id="file"></a>

## The file

The format, the contest's permanent id and the names people see.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `$schema` | text |  | at most 200 characters | Optional link to this JSON Schema, so editors show these descriptions and check the file as you type. Example: `"/schema/contest@1.schema.json"`. |
| `schema` | "worked-all/contest@1" | yes |  | The format and its version. Always "worked-all/contest@1". Example: `"worked-all/contest@1"`. |
| `id` | text | yes | pattern ^[a-z0-9][a-z0-9-]{0,47}$ | The contest's permanent id, used in its web address (/contests/<id>) and by every command. Lower-case letters, digits and hyphens, starting with a letter or digit, up to 48 characters. It can't change once entrants exist. Example: `"wae-2027"`, `"parishes-2023"`. |
| `title` | text | yes | 1 to 80 characters | The name shown everywhere: on the site, the rules page, results and certificates. Up to 80 characters. Example: `"Worked All Europe 2027"`. |
| `tagline` | text |  | at most 160 characters | Optional one-line summary shown under the title on the contest page. Up to 160 characters. Example: `"Work as many European countries as you can"`. |

Example, from the `wae-2027` preset:

```json
{
  "schema": "worked-all/contest@1",
  "id": "wae-2027",
  "title": "Worked All Europe 2027",
  "tagline": "One point for every European country, on every band, in every mode group."
}
```

<a id="period"></a>

## Dates (period)

When contacts count and when logs can be uploaded; optionally split into periods (such as months) with their own tables and rules.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `period` | object | yes |  | When contacts count and when logs can be uploaded; optionally split into periods (such as months) with their own tables and rules. |
| `period.start` | time (UTC, RFC 3339) | yes |  | The first moment contacts count (UTC, RFC 3339). Example: `"2027-01-01T00:00:00Z"`. |
| `period.end` | time (UTC, RFC 3339) | yes |  | The moment contacts stop counting (exclusive: a contact at exactly this time doesn't count). Example: `"2027-12-01T00:00:00Z"`. |
| `period.uploadsCloseAt` | time (UTC, RFC 3339) | yes |  | The last moment logs can be uploaded; usually a few days after the end. Results are then judged. Example: `"2027-12-05T00:00:00Z"`. |
| `period.segments` | list of object |  | at most 24 items | Optional: periods within the contest (up to 24), such as months, each with its own leaderboard and, optionally, its own rules. |
| `period.segments[].id` | text | yes | pattern ^[a-z0-9][a-z0-9-]{0,47}$ | The period's id, used by leaderboards (leaderboards[].segment). Example: `"jan"`. |
| `period.segments[].title` | text | yes | 1 to 80 characters | The period's name on the site. Example: `"January: continents"`. |
| `period.segments[].start` | time (UTC, RFC 3339) | yes |  | When the period starts (UTC). Example: `"2027-01-01T00:00:00Z"`. |
| `period.segments[].end` | time (UTC, RFC 3339) | yes |  | When it ends (exclusive). Example: `"2027-02-01T00:00:00Z"`. |
| `period.segments[].uploadsCloseAt` | time (UTC, RFC 3339) |  |  | Optional: when uploads for this period close (default: the contest's). |
| `period.segments[].contacts` | object |  |  | Optional: extra contact rules for this period, applied on top of the contest's: a contact must pass both. |
| `period.segments[].contacts.bands` | "all" or list of text |  |  | As `contacts.bands`. |
| `period.segments[].contacts.modes` | "all" or list of text |  |  | As `contacts.modes`. |
| `period.segments[].contacts.propagation` | object |  |  | As `contacts.propagation`. |
| `period.segments[].contacts.station` | object |  |  | As `contacts.station`. |
| `period.segments[].contacts.where` | condition |  |  | An extra condition for contacts in this period. Example: `{"band":{"eq":"10m"}}`. |
| `period.segments[].rules` | object |  |  | Optional: this period's own counting rules; anything not given comes from the contest. |
| `period.segments[].rules.entity` | object |  |  | As `entity`. |
| `period.segments[].rules.countOncePer` | list of text |  | 1 to 8 items | This period's own counting rule (see countOncePer). Example: `["entity"]`. |
| `period.segments[].rules.points` | object |  |  | As `points`. |
| `period.segments[].rules.aggregate` | one of the kinds: sum, best, count, segments, bingo |  |  | As `aggregate`. |
| `period.segments[].rules.bonuses` | list of one of the kinds: completeSet, firstToComplete, workedList, eachValue |  | at most 20 items | This period's own bonuses (see bonuses). |
| `period.segments[].rules.bonuses[]<completeSet>` | object |  |  | As `bonuses[]<completeSet>`. |
| `period.segments[].rules.bonuses[]<firstToComplete>` | object |  |  | As `bonuses[]<firstToComplete>`. |
| `period.segments[].rules.bonuses[]<workedList>` | object |  |  | As `bonuses[]<workedList>`. |
| `period.segments[].rules.bonuses[]<eachValue>` | object |  |  | As `bonuses[]<eachValue>`. |

Example, from the `monthly-2028` preset:

```json
{
  "period": {
    "start": "2028-01-01T00:00:00Z",
    "end": "2029-01-01T00:00:00Z",
    "uploadsCloseAt": "2029-01-05T00:00:00Z",
    "segments": [
      {
        "id": "jan",
        "title": "January: continents",
        "start": "2028-01-01T00:00:00Z",
        "end": "2028-02-01T00:00:00Z",
        "rules": {
          "entity": {
            "of": "continent",
            "label": "continent"
          }
        }
      },
      {
        "id": "feb",
        "title": "February: 6m squares",
        "start": "2028-02-01T00:00:00Z",
        "end": "2028-03-01T00:00:00Z",
        "contacts": {
          "bands": [
            "6m"
          ]
        },
        "rules": {
          "entity": {
            "of": "grid4",
            "label": "square"
          }
        }
      },
      {
        "id": "mar",
        "title": "March: club members",
        "start": "2028-03-01T00:00:00Z",
        "end": "2028-04-01T00:00:00Z",
        "contacts": {
          "where": {
            "isMember": {
              "eq": true
            }
          }
        },
        "rules": {
          "entity": {
            "of": "baseCall",
            "label": "member"
          }
        }
      },
      "… 9 more"
    ]
  }
}
```

<a id="entry"></a>

## Who can enter (entry)

Who may enter, any club or group they belong to, and anything they declare when they enter (such as a power category).

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `entry` | object | yes |  | Who may enter, any club or group they belong to, and anything they declare when they enter (such as a power category). |
| `entry.entrants` | "anyone" or condition | yes |  | Who may enter: "anyone", or a condition on the entrant (for example on the members list). The condition uses entrant fields (callsign, group) and the same operators as contact conditions. Example: `"anyone"`, `{"callsign":{"inList":"members"}}`. |
| `entry.groups` | object |  |  | Optional: put entrants in groups (usually their club), taken from a list, for club tables and group leaderboards. |
| `entry.groups.label` | text | yes | 1 to 80 characters | What a group is called on the site, for example "Club". Example: `"Club"`. |
| `entry.groups.from` | text | yes | 1 to 48 characters | The list whose group values give each entrant their group (for example the invited clubs list). Example: `"invited"`. |
| `entry.declarations` | list of object |  | at most 10 items | Choices each entrant makes when they enter, such as a power category. Leaderboards and awards can use them as fields named "declaration.<id>". |
| `entry.declarations[].id` | text | yes | pattern ^[a-z0-9][a-z0-9-]{0,47}$ | The choice's id; conditions refer to it as "declaration.<id>". Example: `"power"`. |
| `entry.declarations[].label` | text | yes | 1 to 80 characters | The question shown to the entrant. Example: `"Power category"`. |
| `entry.declarations[].options` | list of text | yes | 2 to 12 items | The answers they can pick from (2 to 12). Example: `["10W","50W","100W","400W"]`. |
| `entry.declarations[].lock` | text | yes | "never", "on-first-upload" | "never": the entrant can change their answer at any time. "on-first-upload": fixed once they upload their first log. Example: `"on-first-upload"`. |
| `entry.membershipAt` | text |  | "qso", "now" | When list membership is judged for list conditions: "qso" (at the time of each contact, the default) or "now" (as the list stands today). Example: `"qso"`. |

Example, from the `wac-2015` preset:

```json
{
  "entry": {
    "entrants": {
      "callsign": {
        "inList": "members"
      }
    },
    "declarations": [
      {
        "id": "power",
        "label": "Power category",
        "options": [
          "10W",
          "50W",
          "100W",
          "… 1 more"
        ],
        "lock": "on-first-upload"
      }
    ]
  }
}
```

<a id="contacts"></a>

## Which contacts count (contacts)

Which of an entrant's contacts count at all: bands, modes, propagation, which station made them, and any extra condition.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `contacts` | object | yes |  | Which of an entrant's contacts count at all: bands, modes, propagation, which station made them, and any extra condition. |
| `contacts.bands` | "all" or list of text | yes |  | "all", or the list of bands that count (ADIF band names such as "20m", "2m", "70cm"). Example: `"all"`, `["80m","40m","20m","15m","10m"]`. |
| `contacts.modes` | "all" or list of text | yes |  | "all", or the list of modes that count (as loggers record them, such as "SSB", "CW", "FT8"). Example: `"all"`, `["CW"]`. |
| `contacts.propagation` | object |  |  | Optional: leave out, or count only, contacts made via some propagation modes (from ADIF PROP_MODE). |
| `contacts.propagation.exclude` | list of text |  |  | Propagation modes that don't count, as ADIF PROP_MODE codes (for example "INTERNET", "ECH", "RPT"). Example: `["INTERNET","ECH"]`. |
| `contacts.propagation.only` | list of text |  |  | If given, only contacts made via these propagation modes count. Example: `["EME"]`. |
| `contacts.station` | object |  |  | Optional: which station's contacts count for the entrant. |
| `contacts.station.operatorCredit` | true or false | yes |  | true: contacts the entrant made operating another station (a club or contest callsign) count when their callsign is in the log's OPERATOR field. false: only contacts made with their own callsign count. |
| `contacts.station.excludeStations` | list of text |  |  | Station callsigns whose contacts never count (for example the club's own special-event call). Example: `["GB2XYZ"]`. |
| `contacts.where` | condition |  |  | An extra condition every counting contact must meet. See "Conditions" for the shape and the operators. Example: `{"cnty":{"ne":""}}`, `{"any":[{"mode":{"eq":"CW"}},{"band":{"in":["6m","4m"]}}]}`. |

Example, from the `wae-2027` preset:

```json
{
  "contacts": {
    "bands": "all",
    "modes": "all",
    "station": {
      "operatorCredit": true,
      "excludeStations": [
        "G8SRC"
      ]
    }
  }
}
```

<a id="entity"></a>

## What is collected (entity)

What entrants collect: countries, squares, counties, members, parks… and, optionally, which values are valid.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `entity` | object | yes |  | What entrants collect: countries, squares, counties, members, parks… and, optionally, which values are valid. |
| `entity.of` | text | yes | 1 to 48 characters | The field (or classification) whose value is the thing collected, such as "dxcc", "grid4", "cnty" or "call". Example: `"dxcc"`, `"grid4"`, `"cnty"`. |
| `entity.label` | text | yes | 1 to 40 characters | What one of them is called in the rules and on the site. Example: `"country"`, `"square"`. |
| `entity.labelPlural` | text |  | 1 to 40 characters | The plural, when it isn't the label plus "s". Example: `"counties"`. |
| `entity.validSet` | one of: list, countryFile, maidenhead, builtin, values |  |  | Optional: which values count. One of: a list, the country file, Maidenhead squares, a built-in set, or values given here. Contacts with any other value don't count. When the entity is a value the entrant supplies ("custom.<id>"), the custom field's own validSet checks what they type and this one decides what counts; the presets give the same list in both. |
| `entity.validSet<list>` | text |  | 1 to 48 characters | The name of a list the installation holds (see the list file format); only its values count. Example: `"uk-counties-2015"`. |
| `entity.validSet<countryFile>` | object |  |  | Countries from the country file (cty.dat), optionally only some continents. |
| `entity.validSet<countryFile>.continent` | text or list of text |  |  | Only countries on this continent, or these continents (AF, AN, AS, EU, NA, OC, SA). Example: `"EU"`, `["EU","AS"]`. |
| `entity.validSet<countryFile>.includeWaeOnly` | true or false |  |  | For Europe: also count the WAE-only entities (such as Sicily or Shetland). Default true. |
| `entity.validSet<maidenhead>` | object |  |  | Maidenhead locator squares inside the given fields, at a given precision. |
| `entity.validSet<maidenhead>.fields` | list of text | yes | at least 1 items | The two-letter fields that count. Example: `["IO","JO"]`. |
| `entity.validSet<maidenhead>.level` | whole number | yes | 2 to 6 | Precision: 2 (fields), 4 (squares, the usual) or 6 (subsquares). Example: `4`. |
| `entity.validSet<builtin>` | text |  | "prefixInitials" | A set built into the engine: "prefixInitials" (the letters and digits that callsign prefixes can start with). Example: `"prefixInitials"`. |
| `entity.validSet<values>` | list of text, number or true/false |  | 1 to 5000 items | The valid values written out here (1 to 5,000). Example: `["A","B","C"]`. |
| `entity.displayAs` | text |  | "code", "name" | "code" or "name": how entities are shown on progress grids and entrant pages (for countries, "name" shows "Andorra" rather than "C3"). Example: `"name"`. |

Example, from the `wae-2027` preset:

```json
{
  "entity": {
    "of": "country",
    "label": "country",
    "labelPlural": "countries",
    "validSet": {
      "countryFile": {
        "continent": "EU"
      }
    },
    "displayAs": "name"
  }
}
```

<a id="countonceper"></a>

## How often it counts (countOncePer)

How often the same entity can score: once overall (["entity"]), or once per band, mode group, day and so on. Each listed field or classification makes another "slot" in which the entity can be worked again.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `countOncePer` | list of text | yes | 1 to 8 items | How often the same entity can score: once overall (["entity"]), or once per band, mode group, day and so on. Each listed field or classification makes another "slot" in which the entity can be worked again. Example: `["entity"]`, `["entity","modeGroup"]`, `["entity","band","modeGroup"]`. |

Example, from the `wam-2022` preset:

```json
{
  "countOncePer": [
    "entity",
    "modeGroup",
    "bandGroup",
    "… 1 more"
  ]
}
```

<a id="points"></a>

## Points (points)

What each counting contact (each credit) is worth.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `points` | object | yes |  | What each counting contact (each credit) is worth. |
| `points.value` | whole number or object or object or object | yes |  | Points per credit: a number, the distance in kilometres ({"fn":"distanceKm"}), one point per band of distance ({"fn":"distanceBands","km":100}), or the letter values of a callsign ({"fn":"letterValues",…}). Example: `1`, `{"fn":"distanceKm"}`, `{"fn":"distanceBands","km":100}`, `{"fn":"letterValues","of":"call","values":{"A":1,"B":3,"…":"…"}}`. |
| `points.value|1.fn` | "distanceKm" | yes |  | "distanceKm": a credit is worth the distance in kilometres between the two stations. |
| `points.value|2.fn` | "distanceBands" | yes |  | "distanceBands": a credit is worth one point for each whole band of distance. |
| `points.value|2.km` | whole number | yes | 1 to 40000 | The width of each distance band in kilometres. Example: `100`. |
| `points.value|3.fn` | "letterValues" | yes |  | "letterValues": a credit is worth the sum of the values of the characters of a callsign, like a Scrabble word (023). |
| `points.value|3.of` | text | yes | "call", "baseCall" | Which callsign is scored: "call" (the worked callsign as logged, so /P and /M count) or "baseCall" (without /P, /M or a prefix). Example: `"call"`, `"baseCall"`. |
| `points.value|3.values` | object of named entries | yes |  | The value of each letter (and, with digits "table", each digit): single characters A to Z or 0 to 9, each worth a whole number from 0 to 100. Any other character scores nothing. Example: `{"A":1,"B":3,"C":3,"D":2,"E":1,"…":"…","Q":10,"Z":10}`. |
| `points.value|3.digits` | text |  | "face", "table" | "face" (the default): each digit scores its face value (9 scores 9). "table": digits score their value in values, or nothing when absent. Example: `"face"`, `"table"`. |
| `points.value|3.partial` | true or false |  |  | false (the default): values must give all 26 letters. true: a letter missing from values scores nothing. |
| `points.multipliers` | list of object |  | at most 50 items | Contacts meeting a condition are worth more (up to 50 rules). |
| `points.multipliers[].when` | condition | yes |  | The condition (see "Conditions"). Example: `{"mode":{"eq":"CW"}}`. |
| `points.multipliers[].times` | whole number | yes | 2 to 10 | The multiplier, 2 to 10. Example: `2`. |
| `points.multipliers[].label` | text | yes | 1 to 80 characters | The name shown in the rules and explanations. Example: `"CW counts double"`. |
| `points.stack` | true or false |  |  | When several multipliers apply: true multiplies them together; false (the default) uses only the largest. |

Example, from the `wapa-2023` preset:

```json
{
  "points": {
    "value": 1,
    "multipliers": [
      {
        "when": {
          "propPath": {
            "eq": "DIRECT"
          }
        },
        "times": 3,
        "label": "Direct contact"
      },
      {
        "when": {
          "custom.activation": {
            "eq": "YES"
          }
        },
        "times": 10,
        "label": "Parish activation"
      }
    ]
  }
}
```

<a id="aggregate"></a>

## The score (aggregate)

How credits become an entrant's score: "sum" (add them up), "best" (only the best few per band or mode), "count" (count different values), "segments" (add up the periods) or "bingo" (a Bingo card).

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `aggregate` | one of the kinds: sum, best, count, segments, bingo | yes |  | How credits become an entrant's score: "sum" (add them up), "best" (only the best few per band or mode), "count" (count different values), "segments" (add up the periods) or "bingo" (a Bingo card). |
| `aggregate<sum>` | object |  |  | The score is the total of all credits' points. |
| `aggregate<sum>.times` | object |  |  | Optional: then multiply the total by the number of different values of a field worked (classic contest multipliers). |
| `aggregate<sum>.times.distinct` | text | yes | 1 to 48 characters | The field whose different values multiply the total. Example: `"dxcc"`. |
| `aggregate<sum>.groupMultiplier` | object |  |  | Optional: once an entrant has enough credits in the same group (for example the same country), those credits' points are multiplied. |
| `aggregate<sum>.groupMultiplier.per` | list of text | yes | 1 to 4 items | What makes a group: one to four fields, such as ["entity"] or ["entity", "band"]. Example: `["entity"]`. |
| `aggregate<sum>.groupMultiplier.minCredits` | whole number | yes | 1 to 1000 | How many credits in a group before the multiplier applies. Example: `3`. |
| `aggregate<sum>.groupMultiplier.times` | whole number | yes | 2 to 100 | The multiplier, 2 to 100. Example: `2`. |
| `aggregate<sum>.groupMultiplier.label` | text | yes | 1 to 80 characters | The name shown in the rules. Example: `"Full house"`. |
| `aggregate<best>` | object |  |  | Only an entrant's best few credits per group count, and the score is their total. Each credit comes from one contact and carries its band, mode and so on, so a group can use fields that countOncePer doesn't. With 1 point per credit, "best 3 per band" simply caps each band at 3 credits. |
| `aggregate<best>.per` | list of text | yes | at least 1 items | What makes a group, for example ["band"]. Example: `["band"]`. |
| `aggregate<best>.take` | whole number | yes | 1 to 1000 | How many credits per group count. Example: `3`. |
| `aggregate<best>.times` | object |  |  | As `aggregate<sum>.times`. |
| `aggregate<best>.groupMultiplier` | object |  |  | As `aggregate<sum>.groupMultiplier`. |
| `aggregate<count>` | object |  |  | The score is the number of different values of a field among the credits (for example how many countries). |
| `aggregate<count>.of` | text | yes | 1 to 48 characters | The field whose different values are counted. Example: `"entity"`, `"dxcc"`. |
| `aggregate<count>.times` | object |  |  | As `aggregate<sum>.times`. |
| `aggregate<segments>` | object |  |  | A whole-contest table combining the periods' scores (contests with period.segments). |
| `aggregate<segments>.combine` | text |  | "sum", "entered" | "sum" (the default): add up each period's score. "entered": one point for each period in which the entrant scores. Example: `"sum"`. |
| `aggregate<bingo>` | object |  |  | The score comes from the entrant's Bingo card: squares, lines and a full house (see bingo). |

Example, from the `wae-2027` preset:

```json
{
  "aggregate": {
    "kind": "sum"
  }
}
```

<a id="bonuses"></a>

## Bonuses (bonuses)

Extra points on top of the score (up to 20).

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `bonuses` | list of one of the kinds: completeSet, firstToComplete, workedList, eachValue |  | at most 20 items | Extra points on top of the score (up to 20). |
| `bonuses[]<completeSet>` | object |  |  | Bonus points for working every value in the valid set (for example every county). |
| `bonuses[]<completeSet>.points` | whole number | yes | 1 to 100000 | The bonus. Example: `50`. |
| `bonuses[]<completeSet>.per` | text |  | 1 to 48 characters | Optional: award it again for each value of this field (for example once per band). Example: `"band"`. |
| `bonuses[]<completeSet>.label` | text | yes | 1 to 80 characters | The name shown in the rules and on leaderboards. Example: `"All counties"`. |
| `bonuses[]<firstToComplete>` | object |  |  | Bonus points for the first entrant to complete the set. |
| `bonuses[]<firstToComplete>.points` | whole number | yes | 1 to 100000 | The bonus. Example: `25`. |
| `bonuses[]<firstToComplete>.label` | text | yes | 1 to 80 characters | The name shown in the rules. Example: `"First to finish"`. |
| `bonuses[]<workedList>` | object |  |  | Bonus points for working every station on a list (for example every committee member). |
| `bonuses[]<workedList>.list` | text | yes | 1 to 48 characters | The list of stations to work. Example: `"committee"`. |
| `bonuses[]<workedList>.points` | whole number | yes | 1 to 100000 | The bonus. Example: `20`. |
| `bonuses[]<workedList>.per` | text |  | 1 to 48 characters | Optional: award it again for each value of this field. Example: `"modeGroup"`. |
| `bonuses[]<workedList>.label` | text | yes | 1 to 80 characters | The name shown in the rules. Example: `"Committee sweep"`. |
| `bonuses[]<eachValue>` | object |  |  | Points for each different value of a field among the counting contacts (for example each special-event station). |
| `bonuses[]<eachValue>.of` | text | yes | 1 to 48 characters | The field or classification counted (not "entity"). Example: `"sig"`. |
| `bonuses[]<eachValue>.points` | whole number | yes | 1 to 100000 | Points per different value. Example: `5`. |
| `bonuses[]<eachValue>.label` | text | yes | 1 to 80 characters | The name shown in the rules. Example: `"Activator bonus"`. |

Example, from the `parks-peaks-2028` preset:

```json
{
  "bonuses": [
    {
      "kind": "eachValue",
      "of": "activated",
      "points": 5,
      "label": "Places activated"
    }
  ]
}
```

<a id="dimensions"></a>

## Your own classifications (dimensions)

Your own classifications of a contact, usable wherever a field is (in countOncePer, aggregate, breakdown, conditions). Each is either a mapping of a field's values to labels, or the first of several fields that has a value. The built-in modeGroup and bandGroup always exist; defining one with the same name here replaces the built-in for this contest (as wam-2022 does).

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `dimensions` | object of named entries |  |  | Your own classifications of a contact, usable wherever a field is (in countOncePer, aggregate, breakdown, conditions). Each is either a mapping of a field's values to labels, or the first of several fields that has a value. The built-in modeGroup and bandGroup always exist; defining one with the same name here replaces the built-in for this contest (as wam-2022 does). |
| `dimensions{}|0.firstOf` | list of text | yes | 2 to 8 items | The classification is the first of these fields (or classifications) that has a value, in order (2 to 8). Example: `["potaRef","wwffRef"]`. |
| `dimensions{}|1.map` | object of named entries | yes |  | Labels and the values of the field that map to each. Example: `{"Phone":["SSB","FM","AM"],"CW":["CW"]}`. |
| `dimensions{}|1.of` | text |  | 1 to 48 characters | The field whose values are mapped (default: "mode"). Example: `"mode"`. |
| `dimensions{}|1.else` | text | yes | 1 to 40 characters | The label for any value not in the map. Example: `"Data"`. |

Example, from the `wam-2022` preset:

```json
{
  "dimensions": {
    "modeGroup": {
      "of": "mode",
      "map": {
        "SSB": [
          "SSB",
          "USB",
          "LSB"
        ],
        "CW": [
          "CW"
        ],
        "FM": [
          "FM",
          "DIGITALVOICE",
          "DMR",
          "… 4 more"
        ]
      },
      "else": "DATA"
    },
    "bandGroup": {
      "of": "band",
      "map": {
        "VHF": [
          "6m",
          "4m",
          "2m"
        ],
        "UHF": [
          "70cm"
        ],
        "SHF": [
          "33cm",
          "23cm",
          "13cm"
        ]
      },
      "else": "HF"
    }
  }
}
```

<a id="customfields"></a>

## Values entrants supply (customFields)

Values the entrant supplies for some contacts when their log doesn't have them (up to 10). The upload preview asks for them; rules use them as fields named "custom.<id>".

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `customFields` | list of object |  | at most 10 items | Values the entrant supplies for some contacts when their log doesn't have them (up to 10). The upload preview asks for them; rules use them as fields named "custom.<id>". |
| `customFields[].id` | text | yes | pattern ^[a-z0-9][a-z0-9-]{0,47}$ | The field's id; rules refer to it as "custom.<id>". Example: `"parish"`. |
| `customFields[].label` | text | yes | 1 to 80 characters | The question shown on the upload preview. Example: `"Parish"`. |
| `customFields[].appliesWhen` | condition |  |  | Optional: only contacts meeting this condition need the value. Example: `{"band":{"in":["2m","70cm"]}}`. |
| `customFields[].validSet` | one of: list, countryFile, maidenhead, builtin, values | yes |  | As `entity.validSet`. |
| `customFields[].required` | true or false | yes |  | true: contacts without a value don't count; false: they count without it. |

Example, from the `wapa-2023` preset:

```json
{
  "customFields": [
    {
      "id": "parish",
      "label": "Parish",
      "validSet": {
        "list": "parishes-2023"
      },
      "required": true
    },
    {
      "id": "activation",
      "label": "Parish activation",
      "validSet": {
        "values": [
          "YES"
        ]
      },
      "required": false
    }
  ]
}
```

<a id="bingo"></a>

## Callsign Bingo (bingo)

Callsign Bingo: each entrant gets their own card of targets drawn from entity.validSet with the contest's seed; working a target marks its square.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `bingo` | object |  |  | Callsign Bingo: each entrant gets their own card of targets drawn from entity.validSet with the contest's seed; working a target marks its square. |
| `bingo.size` | whole number | yes | 3 to 5 | Squares per side: 3, 4 or 5. Example: `5`. |
| `bingo.freeCentre` | true or false |  |  | true: the centre square is free (odd sizes only). |
| `bingo.diagonals` | true or false |  |  | true: the two diagonals count as lines as well as rows and columns. |
| `bingo.points` | object | yes |  | What a marked square, a completed line and a full card are worth. |
| `bingo.points.square` | whole number |  | 0 to 100 | Points per marked square (default 0). Example: `1`. |
| `bingo.points.line` | whole number | yes | 0 to 1000 | Points per completed line. Example: `10`. |
| `bingo.points.fullHouse` | whole number | yes | 0 to 10000 | Points for marking every square. Example: `50`. |

Example, from the `bingo-2028` preset:

```json
{
  "bingo": {
    "size": 5,
    "freeCentre": true,
    "diagonals": true,
    "points": {
      "square": 1,
      "line": 5,
      "fullHouse": 25
    }
  }
}
```

<a id="leaderboards"></a>

## Leaderboards (leaderboards)

The tables entrants are ranked on (1 to 20). Each can narrow who appears, which contacts count and how they score; anything not given comes from the contest.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `leaderboards` | list of object | yes | 1 to 20 items | The tables entrants are ranked on (1 to 20). Each can narrow who appears, which contacts count and how they score; anything not given comes from the contest. |
| `leaderboards[].id` | text | yes | pattern ^[a-z0-9][a-z0-9-]{0,47}$ | The table's id, used in its web address and by awards. Example: `"overall"`, `"cw"`. |
| `leaderboards[].title` | text | yes | 1 to 80 characters | The table's name on the site. Example: `"Overall"`, `"CW only"`. |
| `leaderboards[].entrants` | condition |  |  | Optional: only entrants meeting this condition appear (for example a power category). Example: `{"declaration.power":{"eq":"10W"}}`. |
| `leaderboards[].contacts` | object |  |  | Optional: extra contact rules for this table, applied on top of the contest's: a contact must pass both. Bands and modes are optional here (the contest's still apply). |
| `leaderboards[].contacts.bands` | "all" or list of text |  |  | As `contacts.bands`. |
| `leaderboards[].contacts.modes` | "all" or list of text |  |  | As `contacts.modes`. |
| `leaderboards[].contacts.propagation` | object |  |  | As `contacts.propagation`. |
| `leaderboards[].contacts.station` | object |  |  | As `contacts.station`. |
| `leaderboards[].contacts.where` | condition |  |  | An extra condition every contact on this table must meet. Example: `{"mode":{"eq":"CW"}}`. |
| `leaderboards[].countOncePer` | list of text |  | 1 to 8 items | Optional: this table's own counting rule (see countOncePer). Example: `["entity","band"]`. |
| `leaderboards[].aggregate` | one of the kinds: sum, best, count, segments, bingo |  |  | As `aggregate`. |
| `leaderboards[].segment` | text |  | pattern ^[a-z0-9][a-z0-9-]{0,47}$ | For contests with periods: the period this table covers. Example: `"jan"`. |
| `leaderboards[].breakdown` | list of text |  | 1 to 2 items | One or two fields to break each entrant's points down by, shown as extra columns (for example points per mode group). Example: `["modeGroup"]`. |
| `leaderboards[].hidden` | true or false |  |  | true: the table isn't shown on the site (it can still feed awards). |
| `leaderboards[].callsignTiles` | true or false |  |  | true: callsigns on this table are shown as letter tiles, each with its value. Only for contests whose points are letter values (023). |

Example, from the `wae-2021` preset:

```json
{
  "leaderboards": [
    {
      "id": "cw-phone-10w",
      "title": "CW/Phone 10W",
      "entrants": {
        "declaration.power": {
          "eq": "10W"
        }
      },
      "contacts": {
        "propagation": {
          "exclude": [
            "RPT",
            "SAT",
            "INTERNET",
            "… 2 more"
          ]
        },
        "where": {
          "modeGroup": {
            "in": [
              "CW",
              "VOICE"
            ]
          }
        }
      }
    },
    {
      "id": "cw-phone-50w",
      "title": "CW/Phone 50W",
      "entrants": {
        "declaration.power": {
          "eq": "50W"
        }
      },
      "contacts": {
        "propagation": {
          "exclude": [
            "RPT",
            "SAT",
            "INTERNET",
            "… 2 more"
          ]
        },
        "where": {
          "modeGroup": {
            "in": [
              "CW",
              "VOICE"
            ]
          }
        }
      }
    },
    {
      "id": "cw-phone-100w",
      "title": "CW/Phone 100W",
      "entrants": {
        "declaration.power": {
          "eq": "100W"
        }
      },
      "contacts": {
        "propagation": {
          "exclude": [
            "RPT",
            "SAT",
            "INTERNET",
            "… 2 more"
          ]
        },
        "where": {
          "modeGroup": {
            "in": [
              "CW",
              "VOICE"
            ]
          }
        }
      }
    },
    "… 3 more"
  ]
}
```

<a id="awards"></a>

## Awards (awards, awardPolicy)

Certificates for the top places on leaderboards, and a rule across all awards.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `awards` | list of object |  | at most 50 items | Optional: certificates for the top places on a leaderboard (up to 50). Leave it out for a contest without awards. |
| `awards[].id` | text | yes | pattern ^[a-z0-9][a-z0-9-]{0,47}$ | The award's id. Example: `"overall-winner"`. |
| `awards[].title` | text | yes | 1 to 80 characters | The award's name on results and certificates. Example: `"Overall winner"`. |
| `awards[].leaderboard` | text | yes | pattern ^[a-z0-9][a-z0-9-]{0,47}$ | The leaderboard it's awarded from. Example: `"overall"`. |
| `awards[].places` | whole number | yes | 1 to 10 | How many places get it (1 to 10). Example: `3`. |
| `awards[].minimumScore` | whole number |  | at least 0 | Optional: the score needed to qualify (default 1). Example: `10`. |
| `awardPolicy` | object |  |  | Optional: rules across all awards. Without it, an entrant can receive several awards. |
| `awardPolicy.oneAwardPerEntrant` | true or false | yes |  | true: an entrant receives at most one award; the next eligible entrant gets any others. |

Example, from the `wae-2021` preset:

```json
{
  "awards": [
    {
      "id": "cw-phone-10w",
      "title": "CW/Phone 10W winner",
      "leaderboard": "cw-phone-10w",
      "places": 1
    },
    {
      "id": "cw-phone-50w",
      "title": "CW/Phone 50W winner",
      "leaderboard": "cw-phone-50w",
      "places": 1
    },
    {
      "id": "cw-phone-100w",
      "title": "CW/Phone 100W winner",
      "leaderboard": "cw-phone-100w",
      "places": 1
    },
    "… 3 more"
  ],
  "awardPolicy": {
    "oneAwardPerEntrant": false
  }
}
```

<a id="ranking"></a>

## Tie-breaks (ranking)

How ties are broken.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `ranking` | object |  |  | How ties are broken. |
| `ranking.tieBreak` | list of text | yes | 1 to 4 items | The order of comparisons for ranking: "score:desc" (higher score), "entities:desc" (more entities), "reachedAt:asc" (reached the score first), "firstUploadAt:asc" (uploaded first). Default ["score:desc", "reachedAt:asc"]. Example: `["score:desc","reachedAt:asc"]`. |

Example, from the `alphabet-2028` preset:

```json
{
  "ranking": {
    "tieBreak": [
      "score:desc",
      "reachedAt:asc"
    ]
  }
}
```

<a id="referencedata"></a>

## Country file and lists (referenceData)

Which version of the country file and lists the contest uses.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `referenceData` | object |  |  | Which version of the country file and lists the contest uses. |
| `referenceData.countryFile` | text |  | "follow", "pinned" | "follow" (the default): use the newest country file the installation imports. "pinned": keep one version for the whole contest, so a country change can't move scores. Example: `"pinned"`. |
| `referenceData.countryFileVersion` | text |  | pattern ^\d{4}-\d{2}-\d{2}$ | With "pinned": the country file version, as a date (YYYY-MM-DD). Example: `"2026-11-30"`. |
| `referenceData.lists` | object of named entries |  |  | Lists the contest uses, each "follow" (the newest version) or pinned to a version. Example: `{"members":"follow"}`. |

Example, from the `wae-2027` preset:

```json
{
  "referenceData": {
    "countryFile": "follow"
  }
}
```

<a id="text"></a>

## Your own words (text)

Your own words for the rules page; everything else on it is generated from the settings.

| Setting | Type | Required | Allowed | Meaning |
|---|---|---|---|---|
| `text` | object |  |  | Your own words for the rules page; everything else on it is generated from the settings. |
| `text.aim` | text |  | at most 4000 characters | A paragraph saying what the contest is for, shown first. Example: `"Work as many European countries as you can, on any band."`. |
| `text.notes` | list of text |  | at most 30 items | Extra notes, each a paragraph (up to 30). |
| `text.interpretations` | list of text |  | at most 30 items | Rulings on questions entrants asked, each a paragraph, shown under "Interpretations". |

Example, from the `alphabet-2028` preset:

```json
{
  "text": {
    "aim": "Alphabet Soup (WORKED_ALL_SPEC §6): beginner-friendly, and every contact can help.",
    "notes": [
      "Each letter counts once on each band. Completing A to Z on a band earns 26 bonus points for that band."
    ]
  }
}
```

<a id="conditions"></a>

## Conditions

A condition is { "<field>": { "<operator>": operand } }, or { "all": [conditions] }, { "any": [conditions] }, { "not": condition }. Several fields in one object must all match. A test on a field the contact doesn't have is false, even "ne", so { "propMode": { "ne": "RPT" } } doesn't match a contact with no PROP_MODE; use { "not": { "propMode": { "eq": "RPT" } } }, or the "absent" operator. Contact conditions use the fields below, "custom.<id>" (custom fields), "declaration.<id>" (entrant declarations) and your own classifications; entrant conditions use "callsign" and "group".

```json
{
  "all": [
    {
      "band": {
        "in": [
          "2m",
          "70cm"
        ]
      }
    },
    {
      "not": {
        "propMode": {
          "eq": "RPT"
        }
      }
    }
  ]
}
```

<a id="vocabulary"></a>

## Vocabulary

The names a Worked All contest file (worked-all/contest@1) may use in conditions, countOncePer, aggregate, breakdown and bonuses. Anything not listed here is refused by the engine.

### Fields

| Field | Type | Group | From the log | Meaning |
|---|---|---|---|---|
| `band` | string | radio | `BAND` | the band: the ADIF band name, such as 20m, 2m or 70cm |
| `baseCall` | string | worked | derived | the worked station's base callsign |
| `call` | string | worked | `CALL` | the worked callsign |
| `cnty` | string | references | `CNTY` | the county (ADIF CNTY) |
| `continent` | string | worked | derived | the worked station's continent |
| `country` | string | worked | derived | the worked station's country |
| `countryName` | string | worked | derived | the worked station's country name |
| `cqZone` | number | worked | derived | the worked station's CQ zone |
| `date` | string | time | `QSO_DATE` | the date (UTC): YYYY-MM-DD |
| `day` | number | time | derived | the day of the month |
| `dayFromMonthEnd` | number | time | derived | the day counting back from the end of the month (1 is the last day) |
| `distanceApprox` | boolean | location | derived | whether the distance was estimated from country centres |
| `distanceKm` | number | location | derived | the distance (km) |
| `dxcc` | number | worked | derived | the worked station's DXCC entity number |
| `grid` | string | location | `GRIDSQUARE` | the worked station's locator |
| `grid2` | string | location | `GRIDSQUARE` | the worked station's Maidenhead field |
| `grid4` | string | location | `GRIDSQUARE` | the worked station's Maidenhead square |
| `grid6` | string | location | `GRIDSQUARE` | the worked station's Maidenhead subsquare |
| `hour` | number | time | `TIME_ON` | the hour (UTC) |
| `iota` | string | references | `IOTA` | the IOTA reference |
| `isMember` | boolean | worked | derived | whether the worked station is a club member |
| `isMobile` | boolean | worked | derived | whether the worked station signed /M |
| `isPortable` | boolean | worked | derived | whether the worked station signed /P |
| `ituZone` | number | worked | derived | the worked station's ITU zone |
| `minute` | number | time | `TIME_ON` | the minute |
| `mode` | string | radio | `MODE` | the mode: as the logger records it (SSB, CW, FM, FT8, RTTY and so on); for CW only use { "mode": { "eq": "CW" } }, for all voice modes use modeGroup |
| `month` | number | time | derived | the month |
| `myGrid` | string | own | `MY_GRIDSQUARE` | your own locator |
| `myPotaRef` | string | own | `MY_POTA_REF` | your own POTA park reference |
| `mySotaRef` | string | own | `MY_SOTA_REF` | your own SOTA summit reference |
| `myWwffRef` | string | own | `MY_WWFF_REF` | your own WWFF reference |
| `nthWeekdayOfMonth` | number | time | derived | which occurrence of that weekday in the month it is |
| `operator` | string | own | `OPERATOR` | the operator |
| `potaRef` | string | references | `POTA_REF` | the POTA park reference |
| `prefix` | string | worked | derived | the worked callsign's CQ WPX prefix |
| `prefixInitial` | string | worked | derived | the first character of the worked callsign's prefix |
| `propMode` | string | radio | `PROP_MODE` | the propagation mode: the ADIF PROP_MODE code (RPT, INTERNET, ECH, EME, SAT, MS, ES, TR, F2 and so on); absent when the log has none |
| `propPath` | string | radio | `PROP_MODE` | how the contact was made: the ADIF PROP_MODE code, or "DIRECT" when the log has none (so repeater contacts are "RPT", internet ones "INTERNET") |
| `satName` | string | radio | `SAT_NAME` | the satellite |
| `segment` | string | time | derived | the contest period |
| `sig` | string | references | `SIG` | the special-interest group |
| `sigInfo` | string | references | `SIG_INFO` | the special-interest reference |
| `sotaRef` | string | references | `SOTA_REF` | the SOTA summit reference |
| `state` | string | references | `STATE` | the state or province |
| `stationCall` | string | own | `STATION_CALLSIGN` | the station callsign used |
| `stationSource` | string | own | derived | how the contact was matched to you |
| `suffixLetter` | string | worked | derived | the last letter of the worked callsign's suffix |
| `txPower` | number | radio | `TX_PWR` | the transmit power (W) |
| `waeOnly` | boolean | worked | derived | whether the country counts only on the CQ/WAE list |
| `weekOfYear` | number | time | derived | the ISO week number |
| `weekday` | string | time | derived | the day of the week: MON, TUE, WED, THU, FRI, SAT or SUN |
| `wwffRef` | string | references | `WWFF_REF` | the WWFF reference |

### Operators

| Operator | Works on | Takes | Reads as | Example |
|---|---|---|---|---|
| `absent` | string, number, boolean | true: always true: matches when the field has no value in the log | the propagation mode is not in the log | `{ "<field>": { "absent": true } }` |
| `between` | number, string | [low, high]: two values of the same type, low first; both ends included | the hour (UTC) is between 9 and 17 | `{ "<field>": { "between": [9,17] } }` |
| `eq` | string, number, boolean | a value: the exact value: text, a number or true/false | the continent is EU | `{ "<field>": { "eq": "EU" } }` |
| `gte` | number, string | a number or text: the lowest value that matches (inclusive) | the distance (km) is at least 1000 | `{ "<field>": { "gte": 1000 } }` |
| `in` | string, number, boolean | a list of values: the values that match, written out, for example ["20m", "40m"] | the band is 20m or 40m | `{ "<field>": { "in": ["20m","40m"] } }` |
| `inList` | string | a list name: the name of a list the installation holds; the value must be on it | the worked callsign is on the members list | `{ "<field>": { "inList": "members" } }` |
| `lte` | number, string | a number or text: the highest value that matches (inclusive) | the transmit power (W) is at most 10 | `{ "<field>": { "lte": 10 } }` |
| `matches` | string | a pattern name: one of the callsign patterns (see "Callsign patterns") | the worked callsign is a UK special-event callsign (GB followed by a digit) | `{ "<field>": { "matches": "specialEventCall" } }` |
| `mod` | number | [n, r]: whole numbers with n > 0 and 0 ≤ r < n; matches when the value divided by n leaves r | the minute is a multiple of 13 | `{ "<field>": { "mod": [13,0] } }` |
| `ne` | string, number, boolean | a value: a value the field must not have | the band is not 60m | `{ "<field>": { "ne": "60m" } }` |
| `notIn` | string, number, boolean | a list of values: values that must not match | the mode is not FT8 or FT4 | `{ "<field>": { "notIn": ["FT8","FT4"] } }` |
| `notInList` | string | a list name: the name of a list; the value must not be on it | the worked callsign is not on the members list | `{ "<field>": { "notInList": "members" } }` |
| `present` | string, number, boolean | true: always true: matches when the field has a value in the log | the worked locator is in the log | `{ "<field>": { "present": true } }` |

### Callsign patterns

Used with the `matches` operator, for example `{ "call": { "matches": "portable" } }`.

| Pattern | Matches | Examples |
|---|---|---|
| `maritimeMobile` | is signed /MM (maritime mobile) |  |
| `mobile` | is signed /M (mobile) |  |
| `portable` | is signed /P (portable) |  |
| `regionalSecondaryLocator` | uses a UK regional secondary locator (such as MW, GM or 2I) |  |
| `specialEventCall` | is a UK special-event callsign (GB followed by a digit) | `GB2RS`, `GB60ATG` |

### Built-in classifications

| Name | Meaning | Of | Values |
|---|---|---|---|
| `bandGroup` | band group | `band` | LF/MF, HF, VHF, UHF; otherwise SHF |
| `modeGroup` | mode group | `mode` | VOICE, CW; otherwise DATA |

### Score kinds (aggregate)

| Kind | Meaning | Settings |
|---|---|---|
| `best` | Only an entrant's best few credits per group count, and the score is their total. Each credit comes from one contact and carries its band, mode and so on, so a group can use fields that countOncePer doesn't. With 1 point per credit, "best 3 per band" simply caps each band at 3 credits. | **per**, **take**, times, groupMultiplier |
| `bingo` | The score comes from the entrant's Bingo card: squares, lines and a full house (see bingo). |  |
| `count` | The score is the number of different values of a field among the credits (for example how many countries). | **of**, times |
| `segments` | A whole-contest table combining the periods' scores (contests with period.segments). | combine |
| `sum` | The score is the total of all credits' points. | times, groupMultiplier |

### Bonus kinds (bonuses)

| Kind | Meaning | Settings |
|---|---|---|
| `completeSet` | Bonus points for working every value in the valid set (for example every county). | **points**, per, **label** |
| `eachValue` | Points for each different value of a field among the counting contacts (for example each special-event station). | **of**, **points**, **label** |
| `firstToComplete` | Bonus points for the first entrant to complete the set. | **points**, **label** |
| `workedList` | Bonus points for working every station on a list (for example every committee member). | **list**, **points**, per, **label** |

(Settings in bold are required.)

### Tie-breaks (ranking.tieBreak)

| Key | Meaning |
|---|---|
| `score:desc` | the higher score ranks first |
| `entities:desc` | more different entities ranks first |
| `reachedAt:asc` | whoever reached their score first ranks first |
| `firstUploadAt:asc` | whoever uploaded their first log first ranks first |
