# Past results (the archive): a guide for organisers

> Every command here also runs as `npm run admin -- …`. The season's calendar and what to do when
> something goes wrong are in [the runbook](OPERATIONS.md).

The Hall of Fame lists every Worked All scheme by year. Schemes run on this site appear by
themselves. Schemes from before the site (before 2026) come from **the results tables published at
the time**, loaded by you from a file. They are shown exactly as published, with the note "Shown as
published at the time; not re-scored", and a link to the original page when you give one. They are
never re-scored and no contacts are invented for them.

## Where the files live

Keep archive files in `data/private/archive/`, one file per scheme (for example
`data/private/archive/wac-2015.json`). That folder is **never committed**: git ignores it, so the
files stay on your computer and in your own backups. Load them into each installation with the
command below. The only archive files in the repository are made-up test files in
`apps/worker/test/fixtures/archive/`.

## The file

```json
{
  "schema": "worked-all/archive@1",
  "id": "wac-2015",
  "title": "Worked All Countries 2015",
  "year": 2015,
  "startsOn": "2015-02-01",
  "endsOn": "2015-11-01",
  "sourceUrl": "https://example.org/results/wac-2015",
  "note": "Results as published in the club newsletter.",
  "tables": [
    {
      "title": "100W category",
      "columns": ["Club"],
      "rows": [
        { "place": 1, "callsign": "G0ZAA", "score": "212", "extra": ["Swindon"] },
        { "place": 2, "callsign": "M0ZBB", "score": "198", "extra": ["Andover"] },
        { "place": 2, "callsign": "G0ZCC", "score": "198", "extra": ["Swindon"] }
      ]
    }
  ]
}
```

| Field | Rule |
|---|---|
| `schema` | Always `"worked-all/archive@1"`. |
| `id` | 3–40 lower-case letters, digits or hyphens; the page's address (`/hall-of-fame/wac-2015`). |
| `title` | Up to 120 characters. |
| `year` | 1990–2100; the Hall of Fame groups by it. |
| `startsOn`, `endsOn` | Optional, `YYYY-MM-DD`. |
| `sourceUrl` | Optional link to the original results page (http or https, up to 500 characters). |
| `note` | Optional, up to 500 characters, shown under the title. |
| `tables` | 1–50 tables, one per category, award or club table as published. |
| `tables[].title` | Up to 120 characters, for example "100W category" or "Andover club". |
| `tables[].columns` | Up to 10 extra column headings beyond place, callsign and score. |
| `rows` | 1–1,000 per table. `place` from 1, never going down (ties share a place). `callsign` valid and not repeated in the table. `score` as published, as text ("1,204 pts" is fine). `extra` gives one value per extra column. |

The winners shown on the Hall of Fame are each table's rows with the lowest place, so a shared
first place shows every winner.

## Making a file from a past results page

1. Open the original results page and copy each table into a spreadsheet, one sheet per table.
2. Keep the place, callsign and score columns exactly as published. Put any other columns you want
   to keep (club, category, country count) into `columns` and `extra`, up to 10.
3. Write the JSON by hand or from the spreadsheet, and save it in `data/private/archive/`.
4. Check it: `npm run archive -- validate data/private/archive/wac-2015.json`. Each problem names
   the exact place, such as `tables[0].rows[3].place: place 2 comes after place 4`.

Copy only what was published. Don't add contacts, times, or anything about people beyond the
callsign and the published result.

## The command

`npm run archive -- <command>`, with the same options as `npm run entrants`: `--env local|remote`
(default local) and `--as <your name>` for the audit trail.

```sh
npm run archive -- validate data/private/archive/wac-2015.json
npm run archive -- import data/private/archive/wac-2015.json --reason "Past results, 2015"
npm run archive -- list
npm run archive -- show wac-2015
npm run archive -- remove-row wac-2015 0 G0ZCC --reason "Removal requested by G0ZCC"
npm run archive -- delete wac-2015 --reason "Imported by mistake"
```

- **validate** checks a file without touching any database.
- **import** validates and stores a scheme. Importing the same `id` again replaces the earlier
  version in one step: visitors see the old or the new, never a mix.
- **remove-row** takes the table's position (0 for the first table) and a callsign.
- Import, remove-row and delete need `--reason`. Each is recorded in the audit trail with your
  name, and the Hall of Fame updates on the next request.

## Privacy and removal on request

An archived table shows callsigns and results that were public when published. If someone asks to
be removed, run `remove-row` for each table they appear in, then remove them from your file in
`data/private/archive/` as well, so a later import doesn't bring them back. The other rows keep
their published places.
