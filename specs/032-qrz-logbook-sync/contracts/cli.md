# Contract: admin, doctor and the season watch

## `npm run admin -- qrz status [--env remote]`

The output lists:

- the number of links by storage and paused state;
- the number of site links overdue by more than 3 hours;
- the oldest due time;
- the number of links refused for more than 7 days;
- pulls in the last 24 hours.

It shows no callsigns of members. The command is read-only.

## `npm run admin -- qrz rotate-secret [--env remote] --yes`

This command re-seals every site key from `QRZ_KEY_SECRET_OLD` to `QRZ_KEY_SECRET`, 50 rows per
batch. It sets `seal_version`, audits `qrz.rotate` with a count, and then prints the step that
deletes the old secret. A dry run is the default; it needs `--yes` against the live site. If a key
can't be opened with either secret, the command stops and says so.

## Setup and doctor

- `npm run setup` offers to create `QRZ_KEY_SECRET`: 32 random bytes, base64, set with
  `wrangler secret put` and never printed.
- `npm run doctor` reports advice (not a failure) when the secret is missing, because "on the site"
  is then unavailable. It reports a failure when site links exist but the secret is missing.

## Status report (015)

`statusReport` gains two items:

- `qrz-overdue:<count>`: site links overdue by more than 3 hours (FR-012d). Command:
  `npm run admin -- qrz status`.
- `qrz-refused:<count>`: site links refused for more than 7 days, given as a count only (FR-018).

Both appear in the daily GitHub notice and on the organiser page through the existing pipeline.

## As built (T038)

- `rotate-secret` takes both secrets from the shell's environment (`QRZ_KEY_SECRET`,
  `QRZ_KEY_SECRET_OLD`), or asks for each, hidden, when run at a terminal. The admin CLI can't read
  the Worker's secrets. It never prints them, and is a dry run unless `--yes`, locally too.
- While both secrets are set on the Worker, it opens a kept key with either.
- `npm run setup` sets `QRZ_KEY_SECRET` without asking, as it does `IP_HASH_SALT`, as 32 random bytes in hex.
  `npm run deploy` doesn't, so an existing site starts keeping keys only when the owner sets it
  (docs/OPERATIONS.md, "QRZ logbook keys").

