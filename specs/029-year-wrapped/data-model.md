# Data Model: Year on the Air ("Wrapped")

**Feature**: [spec.md](spec.md) | **Research**: [research.md](research.md)

## Migration `0017_year_wrapped.sql`

```sql
CREATE TABLE wrapped_years (
  year            INTEGER PRIMARY KEY CHECK (year BETWEEN 2000 AND 2999),
  period_from     INTEGER NOT NULL,           -- Unix seconds, 00:00 UTC on the first day
  period_to       INTEGER NOT NULL,           -- Unix seconds, end of the last day (exclusive)
  country_version TEXT    NOT NULL,           -- country file version used (R4)
  published_at    INTEGER NOT NULL,
  showing         INTEGER NOT NULL DEFAULT 1 CHECK (showing IN (0, 1)),
  members         INTEGER NOT NULL,           -- member rows written
  og_png          BLOB,                       -- link-preview picture (R11), ≤ 200 KB, or NULL
  og_version      INTEGER NOT NULL DEFAULT 0,
  CHECK (period_to > period_from)
);

CREATE TABLE wrapped_members (
  year         INTEGER NOT NULL REFERENCES wrapped_years (year) ON DELETE CASCADE,
  player_id    INTEGER NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  figures_json TEXT    NOT NULL CHECK (length(figures_json) <= 8192),
  PRIMARY KEY (year, player_id)
) WITHOUT ROWID;

CREATE TABLE wrapped_club (
  year         INTEGER PRIMARY KEY REFERENCES wrapped_years (year) ON DELETE CASCADE,
  figures_json TEXT    NOT NULL CHECK (length(figures_json) <= 16384)
);

ALTER TABLE players ADD COLUMN wrapped_choice TEXT NOT NULL DEFAULT 'public'
  CHECK (wrapped_choice IN ('public', 'private', 'none'));
```

**Rollback**: the tables are new and the column has a default, so older code ignores them. To undo,
take the edition down (`wrapped <year> off`) and restore D1 to the deploy's Time Travel bookmark;
there is no down migration (forward-only, as for 0016).

**Lifecycle of an edition**:

```text
(none) ──publish──▶ showing ──off──▶ (rows deleted)
            ▲           │
            └─republish─┘  (replaces every member row and the club row in one batch)
```

**Member choice** (`players.wrapped_choice`):

| Choice | At publish | On the public link |
|---|---|---|
| `public` (default) | row made; counted in comparisons | the story |
| `private` | row made; counted in comparisons | "This one's private" |
| `none` | no row; left out of comparisons | the "nothing to see" page |

Changing to `none` after publish hides the row at once (treated as no row) and the next publish
leaves the member out.

## Card figures

`wrapped_members.figures_json` holds one object, `MemberYear`, versioned by `v` so the page can
refuse an unknown shape. Every card's block is optional: a missing block means the card is left
out (FR-013). Counts are integers; distances are whole kilometres.

```ts
interface MemberYear {
  v: 1;
  callsign: string;                 // registered callsign at publish
  contacts: number;                 // R2
  short?: true;                     // contacts < 10: the short version (US1 scenario 6)
  big: { lastYear?: number; percentile?: number };            // R8
  rhythm: { months: number[] /* 12 */; top: number /* 1–12 */ };
  bands?: { top: string; count: number; share: [band: string, n: number][]; newBands?: string[] };
  modes?: { top: string; groups: { cw: number; phone: number; digital: number; other: number }; newModes?: string[] };
  world?: { countries: number; continents: string[]; allContinents: boolean; zones: number;
            top: { prefix: string; name: string; flag: string; n: number }[];  // up to 5
            points: [prefix: string, lat: number, lon: number][] };           // map, whole degrees
  newForYou?: { countries: string[]; zones: number[]; grids: number };        // only when earlier contacts exist
  furthest?: { km: number; call: string; band: string; prefix?: string; kmPerWatt?: number };
  rarest?: { prefix: string; name: string; flag: string; members?: number };  // members absent = no one else
  buddy?: { call: string; n: number; clubMembersWorked: number };
  grids?: { count: number; squares: string[] /* up to 100, sorted */ };
  outdoors?: { pota: number; sota: number; wwff: number; iota: number; satellite: number };
  schemes?: { contest: string; title: string; place?: number; award?: string; fun: string[]; certificates: number }[];
  personality: { id: PersonalityId };
  lines: Record<string, string>;    // the playful line chosen for each card (R7, rules below)
}
```

### Rules (fixed, golden-tested)

- **contacts**: contacts counting under R2.
- **big.lastYear**: the previous edition's period, same rules; absent when the member had no
  contacts then (spec: change on last year left out).
- **big.percentile**: R8.
- **rhythm.months**: contacts per calendar month (UTC); `top` is the month with most, earliest on a
  tie. No quietest month (FR-002a).
- **bands**: per band in the site's band order; `top` most contacts, first in band order on a tie;
  `newBands` bands with no earlier contact, only when earlier contacts exist. Absent when every
  contact lacks a band.
- **modes**: per mode as stored (submode ignored for `top`), grouped by radio-kit `modeGroup` (R5).
- **world**: from enriched contacts with an entity; `allContinents` when all six inhabited
  continents (AF, AS, EU, NA, OC, SA) are worked (Antarctica counts as a continent worked but isn't
  needed for the badge); `top` by contacts then name. Absent when
  the contest's contacts have no entities (e.g. all unrecognised).
- **newForYou**: countries, zones and 4-character squares in the period with no earlier contact;
  absent when the member has no earlier contacts.
- **furthest**: largest exact distance (both locators, R4), ties to the earliest contact;
  `kmPerWatt` when `tx_pwr` parses to a positive number of watts, rounded to a whole number.
- **rarest**: R8.
- **buddy**: worked callsign with most contacts (≥ 2), first alphabetically on a tie.
- **grids**: distinct 4-character squares from `grid`; absent when none.
- **outdoors**: distinct POTA, SOTA, WWFF and IOTA references worked; satellite contacts
  (`prop_mode = 'SAT'` or a `sat_name`); absent when all are zero.
- **schemes**: contests whose results were finalised (007) with a final revision published in the
  period's year: the member's best place, award, fun awards (026) and certificate count.

### Personality (first rule that matches wins)

| id | Name | Rule |
|---|---|---|
| `dx-hunter` | The DX Hunter | ≥ 50 % of contacts outside the member's own continent and ≥ 25 countries |
| `park-hunter` | The Park Hunter | ≥ 20 distinct POTA, SOTA or WWFF references |
| `band-hopper` | The Band Hopper | ≥ 6 bands |
| `collector` | The Collector | ≥ 100 4-character squares, or ≥ 50 countries |
| `ragchewer` | The Ragchewer | ≥ 60 % phone and a buddy with ≥ 5 contacts |
| `key-pounder` | The Key Pounder | ≥ 60 % CW |
| `data-whizz` | The Data Whizz | ≥ 60 % digital |
| `all-rounder` | The All-Rounder | otherwise |

Each has a fixed, kind description and its own badge artwork.

### Playful lines

Each card has an ordered list of `(condition, template)` pairs over its figures; the first whose
condition holds is used, with figures filled in. For example, the big number: `contacts ≥ 8760` →
"That's more than one an hour, all year"; `contacts ≥ 365` → "That's one every {hoursPer} hours";
otherwise "Every one of them counted". Templates are reviewed for tone (never mocking, US2 scenario 5)
and every template has a test with its smallest qualifying figures.

## Club figures

`wrapped_club.figures_json`, `ClubYear`:

```ts
interface ClubYear {
  v: 1;
  members: number;                       // members with contacts, excluding `none`
  contacts: number;
  countries: number;
  points: [prefix: string, lat: number, lon: number][];
  topMonth: number;
  bands: [band: string, n: number][];
  modes: { cw: number; phone: number; digital: number; other: number };
  publicMembers: string[];               // callsigns whose story is public, for links
}
```

Not written when `members < 3` (FR-016).

## API shapes

See [contracts/http.md](contracts/http.md). The member page receives `MemberYear` plus the avatar
version, the edition's year and period, and the club's name.

## Audit actions

| Action | Target | Detail |
|---|---|---|
| `wrapped.publish` | `<year>` | `{ members, club: boolean, countryVersion, from, to, republish: boolean }` |
| `wrapped.off` | `<year>` | `{ members }` |
| `wrapped.picture` | `<year>` | `{ bytes }` |
| `me.wrapped_choice` | member callsign | `{ from, to }` |
