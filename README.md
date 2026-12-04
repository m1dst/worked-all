# Worked All

A website for running amateur radio club **"Worked All …" award schemes**: countries, squares,
prefixes, members, parks, or anything else a rules document can describe.
Members upload ADIF logs; the site scores them automatically, shows the rules, live leaderboards
and personal progress, and publishes the winners.

Each club runs its **own installation** on Cloudflare's **Free plan**, like its sister project
[War Machines](https://github.com/m1dst/warmachines), with which it shares code through
`@sdarc/radio-kit`.

> **Status:** in development; a club's own site installs with `npm run setup`. Built so far: the rules engine
> (`packages/rules-engine`, spec 002), reference data (`packages/refdata` and the Worker's scheduled
> jobs, spec 003), entrants and entry (sign-in, entries, the site's frame and entrant pages,
> spec 004), log upload and scoring (preview, upload, replace, custom values, re-scoring and
> the organiser's rebuild, spec 005), and the public site (home, contest pages, leaderboards,
> entrant pages, the Hall of Fame with archived past schemes, and Help, spec 006), and the contest
> lifecycle and results (automatic transitions, judges' adjustments, awards, published results
> with corrections, and printable certificates, spec 007), and the organiser's tooling (one `npm run admin`
> front door with a status check, next year's contest from this year's, previews, audited rules
> amendments, and backup and restore, spec 008), and installation and CI/CD (a guided, re-runnable
> `npm run setup`, `npm run deploy` with a rollback point, `npm run doctor`, and GitHub workflows
> that check every change and deploy `main`, spec 009), and the rules playground (design a rules
> document, see its rules page and score logs against it in the browser or with
> `npm run playground`, spec 010), and two new formats: monthly challenges, where each period counts
> something different, and Callsign Bingo, with fair, checkable cards (spec 011), and a scheme library
> of ready, tested presets for new kinds of Worked All (parks, summits, distance, fields, zones,
> satellites, special events, a club net ladder and Alphabet Soup; spec 012,
> [docs/scheme-library.md](docs/scheme-library.md)). Spec 013 prepares the launch: a read-only
> launch check (`npm run launch-check`), a rehearsal of the whole season on a local installation
> (`npm run rehearse`), radio-kit 0.1.0 ready for its tag with `npm run kit:switch`, and the
> owner's dated steps in [docs/LAUNCH.md](docs/LAUNCH.md). Spec 014 proves WORKED_ALL_SPEC §13's nine
> acceptance criteria in [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) (`npm run acceptance`). Spec 015 adds the
> season watch: a daily GitHub notice when the site needs the organiser, and a weekly summary
> (`npm run watch`; [docs/OPERATIONS.md](docs/OPERATIONS.md#the-season-watch)). Other clubs can install once the shared
> radio-kit is public.
> Start with:
>
> - [Product, rules-engine and delivery specification](WORKED_ALL_SPEC.md)
> - [Constitution](.specify/memory/constitution.md)
> - [Installing and updating Worked All](docs/INSTALL.md)
> - [CI and automatic deploys](docs/CI.md)
> - [Running a season: the organiser's runbook](docs/OPERATIONS.md)
> - [Launching SDARC's Worked All for WAE 2027: the owner's dated steps](docs/LAUNCH.md)
> - [Acceptance register: WORKED_ALL_SPEC §13, criterion by criterion](docs/ACCEPTANCE.md)
> - [The rules playground: a guide for organisers](docs/playground.md)
> - [Reference data: a guide for organisers](docs/reference-data.md)
> - [Entrants: a guide for organisers](docs/entrants.md)
> - [Scoring: a guide for organisers](docs/scoring.md)
> - [Past results (the archive): a guide for organisers](docs/archive.md)
> - [Results: a guide for organisers](docs/results.md)

## Running it locally

Node 22.12 or later. On Windows, run commands from an upper-case drive path (`L:\…`).

```text
npm install
npm run dev            # local database, the Worker on :8787 and the site on http://localhost:5173
npm test               # unit and integration tests (Node, workerd, jsdom)
npm run test:e2e       # Playwright: journeys, accessibility, keyboard (first: npx playwright install chromium)
npm run rehearse       # the whole WAE 2027 season on a fresh local install; report in test-results/rehearsal/
npm run launch-check -- --local   # is this installation ready for the season's first day?
npm run entrants -- registration show --config wrangler.dev.generated.jsonc
```

To install a club's own site, see [docs/INSTALL.md](docs/INSTALL.md) (`npm run setup`, then
`npm run deploy` after each update, and `npm run doctor` when something looks wrong).

The organiser tools are `npm run refdata` (reference data and the contest registry),
`npm run entrants` (entrants, recovery, aliases, entries, registration) and `npm run scoring`
(rebuild and compare results, re-score progress, scoring jobs, explanations).

## How changes are made

This project uses [GitHub Spec Kit](https://github.com/github/spec-kit): every feature gets a
specification, plan and task list under `specs/` before code, and decisions are recorded in
`docs/decisions/`. The feature breakdown is in [WORKED_ALL_SPEC.md §2](WORKED_ALL_SPEC.md#2-mandatory-github-spec-kit-process).

## Licence

[MIT](LICENSE).
