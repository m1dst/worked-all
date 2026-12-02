# Worked All

A website for running amateur radio club **"Worked All …" award schemes**: countries, squares,
prefixes, members, parks, or anything else a rules document can describe.
Members upload ADIF logs; the site scores them automatically, shows the rules, live leaderboards
and personal progress, and publishes the winners.

Each club runs its **own installation** on Cloudflare's **Free plan**, like its sister project
[War Machines](https://github.com/m1dst/warmachines), with which it shares code through
`@sdarc/radio-kit`.

> **Status:** in development, not yet deployable. The rules engine (`packages/rules-engine`, spec
> 002) and reference data (`packages/refdata` and the Worker's scheduled jobs, spec 003) are built;
> uploads, sign-in and the website follow. Start with:
>
> - [Product, rules-engine and delivery specification](WORKED_ALL_SPEC.md)
> - [Constitution](.specify/memory/constitution.md)
> - [Reference data: a guide for organisers](docs/reference-data.md)

## How changes are made

This project uses [GitHub Spec Kit](https://github.com/github/spec-kit): every feature gets a
specification, plan and task list under `specs/` before code, and decisions are recorded in
`docs/decisions/`. The feature breakdown is in [WORKED_ALL_SPEC.md §2](WORKED_ALL_SPEC.md#2-mandatory-github-spec-kit-process).

## Licence

[MIT](LICENSE).
