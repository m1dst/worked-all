# Contract: The nine presets (012)

Each preset must:
- validate with no errors or warnings;
- score its fixture to `expected.json` in Node, workerd and jsdom;
- render `rules.expected.md`;
- be accepted by `contest new --from <id>`;
- be listed in the playground with sample logs.

The rules each one encodes are in [data-model.md](../data-model.md). Its deviations from WORKED_ALL_SPEC
§6 are in research R2.

## Log fields entrants need (for the guide)

| Preset | ADIF fields that must be present | A contact without them |
|---|---|---|
| Worked All Parks | `POTA_REF` | counts nowhere ("no park reference") |
| Worked All Summits | `SOTA_REF` | counts nowhere |
| Kilometre Club | `GRIDSQUARE` and `MY_GRIDSQUARE` | counts nowhere ("no locator") |
| Worked All Fields | `GRIDSQUARE` (2 or more characters) | counts nowhere |
| Worked All Zones | none: the zone comes from the callsign and the country file | (always has a zone unless the call is unknown) |
| Worked All Satellites | `PROP_MODE` = SAT and `SAT_NAME` | not a satellite contact, or no satellite: counts nowhere |
| GB Special-Event Hunter | none | not special event: counts nowhere |
| Club Net Ladder | none (the time and the members list decide) | off the net, or not a member: counts nowhere |
| Alphabet Soup | none | no letter in the suffix: counts nowhere |

## The organisers' guide (`docs/scheme-library.md`)

One entry per preset:
- **id and title**;
- **what it rewards**, in one sentence;
- **log fields**, from the table above;
- **caveats**, such as approximate distances on four-character locators, or the net time to edit;
- **differs from the sketch**, from research R2;
- **start from it** with `npm run admin -- contest new --from <id> --id <new-id>`, or the
  playground.
