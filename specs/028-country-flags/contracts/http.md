# HTTP contract changes: Country Flags

All under `/api/v1/`. Additions only: every new field is optional, no field is removed or renamed,
and no route is added. A `flag` value is a flag code (data-model.md); the page shows
`/flags/<code>.png`. A field is **absent** (not null) where no flag applies.

## Static files (new, not under `/api/`)

### `GET /flags/<code>.png`

Served by Cloudflare's static assets without running the Worker. 32 × 24 PNG,
`Cache-Control: public, max-age=604800`, the site's usual security headers. An unknown code gets the
SPA's not-found handling (the `<img>` shows nothing; the text beside it is unaffected).

### `GET /licences/flag-icons-MIT.txt`

The flag designs' licence.

## Country lists

### `GET /contests/:id/entrants/:callsign` (changed)

- `flag?`: the entrant's flag, from `entries.home_entity`. Absent when NULL.
- `grid.entities[].flag?`: present only when the contest's entity is a DXCC country.
- `map`: unchanged. No flags on the map (FR-018).

### `GET /contests/:id/me/next` (changed)

- `items[].flag?`: present only when the contest's entity is a DXCC country.

### `GET /contests/:id/rules` (changed)

- `countries?: { id: string; name: string; flag: string }[]`: present only when the entity is a DXCC
  country and the valid set has at most 500 members. Sorted by name (`en-GB`). `id` is the primary
  prefix.

## Callsigns

### `GET /contests/:id/boards/:board` (changed)

- `rows[].flag?`, from the joined `entries.home_entity`. No new statement.

### `GET /contests/:id/results`, `/results/revisions/:n`, `/results/boards/:board` (changed)

- `awards[].places[].winners[].flag?`, `segments[].winners[].flag?`,
  `funAwards[].winners[].flag?`, `rows[].flag?`: from `entries` joined on
  `(contest_id, player_id)` inside the queries already made. The live value is shown beside the
  published result. The published revision itself is unchanged (constitution V).

### `GET /hall-of-fame` (changed)

- Site schemes: `winners[].flags?: (string | null)[]`, the same length and order as `callsigns`.
  Archived schemes: unchanged, no flags.

### `GET /home` (unchanged)

Leaders on the home page show callsigns only; no flags in this feature.

## My contacts

### `GET /contests/:id/me/contacts` (changed)

- `countryColumn?: true`: present when the contest's entity is a DXCC country.
- `contacts[].country?: { name: string; flag: string } | null`: present with `countryColumn`. `null`
  means the country file doesn't recognise the worked callsign; the page says "Not recognised".

## Errors

None new. Flags never cause an error: a missing table row gives `xx`, and a missing home entity
omits the field.
