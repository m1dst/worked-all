# Worked All

A website for running amateur radio club **"Worked All …" award schemes**: countries, squares,
prefixes, members, parks, or anything else a rules document can describe.
Members upload ADIF logs; the site scores them automatically, shows the rules, live leaderboards
and personal progress, and publishes the winners.

Each club runs its **own installation** on Cloudflare's **Free plan**, like its sister project
[War Machines](https://github.com/m1dst/warmachines), with which it shares code through
`@sdarc/radio-kit`.

> **Status:** in development, not yet deployable. Built so far: the rules engine
> (`packages/rules-engine`, spec 002), reference data (`packages/refdata` and the Worker's scheduled
> jobs, spec 003), and entrants and entry (sign-in, entries, the site's frame and entrant pages,
> spec 004). Uploads, the public contest pages and results follow. Start with:
>
> - [Product, rules-engine and delivery specification](WORKED_ALL_SPEC.md)
> - [Constitution](.specify/memory/constitution.md)
> - [Reference data: a guide for organisers](docs/reference-data.md)
> - [Entrants: a guide for organisers](docs/entrants.md)

## Running it locally

Node 22.12 or later. On Windows, run commands from an upper-case drive path (`L:\…`).

```text
npm install
npm run dev            # local database, the Worker on :8787 and the site on http://localhost:5173
npm test               # unit and integration tests (Node, workerd, jsdom)
npm run test:e2e       # Playwright: journeys, accessibility, keyboard (first: npx playwright install chromium)
npm run entrants -- registration show --config wrangler.dev.generated.jsonc
```

The organiser tools are `npm run refdata` (reference data and the contest registry) and
`npm run entrants` (entrants, recovery, aliases, entries, registration).

## How changes are made

This project uses [GitHub Spec Kit](https://github.com/github/spec-kit): every feature gets a
specification, plan and task list under `specs/` before code, and decisions are recorded in
`docs/decisions/`. The feature breakdown is in [WORKED_ALL_SPEC.md §2](WORKED_ALL_SPEC.md#2-mandatory-github-spec-kit-process).

## Licence

[MIT](LICENSE).
