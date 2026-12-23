# Contract: commands for the club (doctor, scoring, setup, deploy)

## `npm run doctor`

`doctor` gains one line in its Cloudflare section, **Scoring runner**, read from the live database
(research R5):

| State | Status | Detail (example) | Fix |
|---|---|---|---|
| idle | ok | `idle: nothing queued; 12 rounds today` | none |
| working | ok | `working: last round 0:04 ago; 3 requests, 41 jobs queued; 840 of 20,000 rounds; 0.6 M of 2.5 M rows read` | none |
| paused | advice | `paused until 00:00 UTC: today's 2.5 M scoring reads are used` (or `90,000 rows written`) | none: it resumes by itself |
| out of rounds | advice | `20,000 rounds used today; the scheduled run is scoring until 00:00 UTC` | none |
| switched off | advice | `switched off (reason given, by whom, when); the scheduled run is scoring` | `npm run scoring -- runner on --reason "…"` |
| stuck | fail | `work queued 0:23 ago with no round since 0:41 ago` | `npm run deploy`; if that doesn't fix it, see OPERATIONS.md "Scoring runner" |
| not deployed | fail | `the live site has no scoring runner` | `npm run deploy` |

`--json` carries the same fields: `state`, `lastRoundAt`, `queuedRequests`, `queuedJobs`, `rounds`,
`rowsRead`, `limits`.

"Not deployed" is decided from the live Worker's bindings (the Cloudflare API's Worker settings,
`GET /accounts/:id/workers/scripts/:name/settings`), not from D1. If that call is not available to
the signed-in token, the line falls back to the D1 mirror alone and says so.

## `npm run scoring -- requests` (existing)

The output gains a line:

```text
Pace: scoring runner, about 1,000,000 re-checks a day (1.9 M of today's 2.5 M reads left).
      About 4 minutes for what is queued.
```

When the runner is absent or switched off, the line reads:

```text
Pace: scheduled run only, about 288,000 re-checks a day.
```

When a guard is the limit, the line says so and when scoring resumes (research R9).

## `npm run scoring -- runner on|off --reason "…"` (new)

- It sets `scoring.runner`. `--reason` is required, as for other switches, and `--as <name>` and
  `--env remote` work as for the other admin commands.
- It writes the `scoring.runner.set` audit row.
- It prints the new state and what follows, for example: `Scoring runner off. The scheduled run
  scores alone, every 5 minutes.`
- It is idempotent: setting the current value again prints that nothing changed and writes no
  audit row.

## `npm run setup`, `npm run deploy`

- **No new question, step or flag.** The config both commands generate gains the binding and the
  `migrations` entry, with no account-specific value (constitution II).
- **Deploy** applies migration 0025 and deploys the class. Both are additive, and every record is
  kept.
- **Release order** (research R8): the class ships inert in one release, and the feature in a
  later one. `deploy` needs nothing different for either.

## `docs/OPERATIONS.md`

A new section, **Scoring runner**, covers:

- what the runner is;
- what `doctor`'s states mean;
- the switch;
- why `wrangler rollback` cannot go back past the release that added the class, and what to do
  instead: the switch, or deploying a fix forward;
- what to check in the logs (`scoring_runner` lines).

The deploy section's rollback note links to it.
