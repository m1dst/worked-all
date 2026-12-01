# Contract: Explanation codes and messages (en-GB)

Codes are stable: never renamed, only added. `{…}` placeholders are filled from the QSO, rules and winner.
The first failing check, in this order, determines the code.

| # | Code | Message template |
|---|---|---|
| 1 | `ENTRANT_NOT_ELIGIBLE` | "You're not in this table ({boardTitle}): {reason}." |
| 2 | `OUTSIDE_PERIOD` | "Made on {date} {time} UTC, outside {periodOrSegment} ({start} to {end})." |
| 3 | `BAND_EXCLUDED` | "{band} doesn't count here. Counting bands: {bands}." |
| 4 | `MODE_EXCLUDED` | "{mode} doesn't count here. Counting modes: {modes}." |
| 5 | `PROPAGATION_EXCLUDED` | "Contacts via {propMode} don't count here." |
| 6 | `STATION_EXCLUDED` | "Contacts made as {stationCall} don't count{operatorHint}." |
| 7 | `FIELD_MISSING` | "This needs {fieldLabel}, which isn't in your log for this contact." |
| 8 | `ENTITY_UNKNOWN` | "{call} couldn't be matched to a {entityLabel} (country file {version})." |
| 9 | `FILTER_NOT_MET` | "Doesn't meet: {renderedPredicate}." |
| 10 | `ENTITY_NOT_IN_SET` | "{entityValue} isn't one of the {count} {entityLabelPlural} in this contest." |
| 11 | `ALREADY_CREDITED` | "Already credited: {creditLabel} was first worked with {winnerCall} on {winnerDate} at {winnerTime} UTC." |
| 12 | `COUNTED` | "Counts: {creditLabel}, {points} point{s}{multiplierNote}." |

`creditLabel` renders the credit key with labels, e.g. "Germany · 20m · Voice".
`renderedPredicate` uses the same phrases as the rules page (contract rules-document.md, R8).
Approximations append a note, e.g. "(distance estimated from country centres)".
