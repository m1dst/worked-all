# Worked All

A website for running amateur radio club **"Worked All …" award schemes**: countries, counties,
locator squares, prefixes, postcodes, club members, parks, summits, or anything else a rules
document can describe.

Members upload their ADIF logs. The site scores them automatically, shows the rules, live
leaderboards and each member's progress, and when the scheme ends, publishes the results and
winners.

Each club runs its **own installation** in its own Cloudflare account, on the **Free plan**: no
shared service, no licence key, no paid infrastructure. It is the sister project of
[War Machines](https://github.com/m1dst/warmachines), and both share code through
[radio-kit](https://github.com/m1dst/radio-kit).

[![CI](https://github.com/m1dst/worked-all/actions/workflows/ci.yml/badge.svg)](https://github.com/m1dst/worked-all/actions/workflows/ci.yml)

## What it does

- **One engine, many schemes.** Each scheme is a rules document (JSON), not code. A new year's
  scheme starts from last year's: change what you like, preview it against real logs, and publish.
- **Rules pages written from the rules,** so what members read is exactly what gets scored.
- **Upload and forget.** Before sending a log, members see a preview of what will count in each
  open scheme. They can upload again or replace a log at any time, and one upload counts towards
  every scheme that is open.
- **Live leaderboards and progress:** what each member has worked, and what they still need.
- **Results:** automatic start and finish, a judging period with recorded adjustments, awards,
  published results with corrections, printable certificates, and a Hall of Fame of past schemes.
  A scheme the club ran somewhere else can be re-run from the members' logs and published like any
  other ([how](docs/OPERATIONS.md#a-past-contest-should-be-re-run-from-members-logs)).
  Certificates match the scheme: Scrabble tiles for a letter-score scheme, a bingo card, hills for
  parks and summits, a globe for distance.
- **Unofficial fun awards:** seventeen just-for-fun awards (The Grinder, Night Owl, The Long
  Hauler…) worked out from the members' contacts, with their own cards on the Results tab and
  printable certificates. They never change the results ([how](docs/results.md#fun-awards)).
- **More than one kind of scheme:**
  - year-long "Worked All" schemes, with several running side by side if you like;
  - monthly challenges, where each month counts something different;
  - Callsign Bingo, with fair cards anyone can check;
  - secret bonus times, fixed before the scheme starts and revealed when uploads close.
- **A library of ready-made schemes** to start from: parks and summits, distance, fields, CQ
  zones, satellites, special events, a club net ladder, Alphabet Soup, Scrabble, and the schemes the
  Swindon & District Amateur Radio Club has run since 2015
  ([the scheme library](docs/scheme-library.md)).
- **A rules playground** (`/playground` on any site): design a scheme in the browser, see its rules
  page and score sample logs against it, without installing anything.
- **Avatars:** a badge from each member's callsign, or a photo they frame on their phone or computer;
  an organiser approves each photo before it shows, and hidden details such as location are removed.
- **Country flags** beside country names and members' callsigns, served by the site itself.
- **Year on the Air:** each December, a colourful story of cards about every member's contacts in the
  club's schemes, shared as a picture or a link, with a card for the club; members can make theirs
  private. Each card moves in its own way, and the organiser can add music.
- **Activity for organisers:** how the season is going, which schemes are busiest, who has gone
  quiet and who is nearly there, from small weekly summaries.
- **No passwords.** Members claim their callsign once and get a private access key. The organiser
  can limit who may register, for example to club members and invited clubs.
- **The organiser works from the command line** (`npm run admin`), with checks, previews and a
  record of every change. A daily GitHub notice says when the site needs attention.

Scores are on the honour system, as in most club award schemes: there is no QSL or LoTW
cross-checking.

## Screenshots

From a local rehearsal of a whole season (`npm run rehearse`), with synthetic entrants and logs.

| Home | Live leaderboard |
| --- | --- |
| ![The home page, with the winners announced](docs/screenshots/home.png) | ![The overall leaderboard, with points by mode group](docs/screenshots/leaderboard.png) |
| **Published results** | **An entrant's page** |
| ![The published results and awards](docs/screenshots/results.png) | ![An entrant's score, judges' adjustment and contacts](docs/screenshots/entrant.png) |
| **Printable certificate** | **Rules playground** |
| ![A winner's certificate: a navy frame, a faint world map with Europe picked out, a gold rosette and a QR code to verify it](docs/screenshots/certificate.png) | ![The rules playground: a preset's JSON beside its rules page](docs/screenshots/playground.png) |

<p align="center"><img src="docs/screenshots/phone-results.png" alt="The results page on a phone" width="300"></p>

## Running it for your club

You need **Node.js 22.12+**, **git**, and a **Cloudflare account** (the free plan is enough).

```bash
git clone https://github.com/m1dst/worked-all.git
cd worked-all
npm ci
npm run setup        # guided: signs in to Cloudflare, creates the Worker and database, deploys
```

`npm run setup` can be run again at any time; it finds what already exists and never deletes data.
The full guide, including automatic deploys from GitHub, is [Installing and updating](docs/INSTALL.md).

| Task | Command / guide |
|---|---|
| Deploy an update | `npm run deploy` |
| Check the installation's health | `npm run doctor` |
| Run a season | `npm run admin` ([the organiser's runbook](docs/OPERATIONS.md)) |
| Design a scheme | `npm run playground` ([the rules playground](docs/playground.md)) |

### Guides for organisers

- [Running a season](docs/OPERATIONS.md)
- [Launching a season](docs/LAUNCH.md): the dated steps SDARC follows for its first season, WAE 2027
- [The scheme library](docs/scheme-library.md) and [the rules reference](docs/rules-reference.md)
- [The rules playground](docs/playground.md)
- [Entrants](docs/entrants.md), [scoring](docs/scoring.md), [results](docs/results.md) and
  [past results](docs/archive.md)
- [Reference data](docs/reference-data.md): country files and lists
- [CI and automatic deploys](docs/CI.md)
- [Staying within the Free plan](docs/FREE_TIER_BUDGET.md)

## Development

```bash
npm ci
npm run dev          # local database, the Worker on :8787 and the site on http://localhost:5173
```

No Cloudflare account is needed for local development. On Windows, run commands from an
upper-case drive path (`L:\…`, not `l:\…`).

| Command | What it does |
|---|---|
| `npm test` | Unit and integration tests |
| `npm run test:e2e` | Browser tests: journeys, accessibility and keyboard use (first run `npx playwright install chromium`) |
| `npm run lint` · `npm run format` · `npm run typecheck` | Code quality |
| `npm run rehearse` | A whole season on a fresh local installation |
| `npm run acceptance` | The product's acceptance criteria, checked one by one ([register](docs/ACCEPTANCE.md)) |

**Repository layout:**

| Path | Contents |
|---|---|
| [`packages/rules-engine`](packages/rules-engine) | The rules engine: validates rules documents and scores contacts against them |
| [`packages/refdata`](packages/refdata) | Reference data: countries, callsigns and the lists schemes count, such as counties |
| [`apps/worker`](apps/worker) | Cloudflare Worker: the API, uploads, scoring, scheduled jobs |
| [`apps/web`](apps/web) | The website (React and Vite) |
| [`contests`](contests) | Ready-made schemes, lists and the rules document schema |
| [`migrations`](migrations) | Database migrations |
| [`scripts`](scripts) | Setup, deploy, doctor, admin and the CI checks |
| [`specs`](specs) | Feature specifications, plans and tasks |

### How changes are made

This project uses [GitHub Spec Kit](https://github.com/github/spec-kit): every feature has a
specification, plan and task list under [`specs/`](specs) before any code, and design decisions are
recorded in [`docs/decisions/`](docs/decisions). The product specification is
[WORKED_ALL_SPEC.md](WORKED_ALL_SPEC.md).

## Credits

Designed and written by **M1DST** for the
[Swindon & District Amateur Radio Club](https://www.sdarc.net).

## Licence

**Worked All must not be used commercially.** It is free for clubs, hobbyists and other
non-commercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may copy it, change
it and share it for any non-commercial purpose. Commercial use needs written permission from M1DST.

Bundled third-party material keeps its own licence, served with the site under `/licences/`: the
Inter and Roboto fonts (SIL Open Font License) and the flag designs of
[flag-icons](https://github.com/lipis/flag-icons) (MIT), drawn as small pictures by radio-kit.
