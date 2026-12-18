# Organiser commands (037)

These are added to the existing `settings` group: `npm run entrants -- settings notice …`, also
listed under `npm run admin -- settings`. They accept the usual `--env local|remote`, `--as <name>`
and `--yes` options. Every write needs `--reason "<why>"`.

| Command | Effect | Refuses |
|---|---|---|
| `settings notice set --title "…" --text "…" --url <url> [--link-text "…"] [--until YYYY-MM-DD] --reason "…"` | stores `home.notice`, replacing any notice before it; audited as `settings.notice` | a missing or over-long title, text or link wording; an address that fails the club-website check; a date that isn't a real `YYYY-MM-DD` date |
| `settings notice show` | prints the notice and its state | — |
| `settings notice clear --reason "…"` | deletes `home.notice`; audited as `settings.notice-clear` | — |

A missing `--title`, `--text` or `--url` is a usage error (exit 2). A value that fails its rule is
a refusal (exit 1), and nothing is stored. Messages name the field, for example:

- `The title can be at most 80 characters (this one is 93).`
- `ftp://example.org isn't a usable address: it must start with http:// or https://, …` (the same
  wording as `club-url`)
- `2027-02-30 isn't a date; give the last day to show the notice as YYYY-MM-DD.`

An `--until` date already past is accepted. The reply then opens "The notice is stored:" instead
of "The home page now shows a notice:" and ends with the warning "That day has passed, so the home
page won't show it."

## Replies

`set`:

```text
The home page now shows a notice:
  War Machines 2027 (On another site)
  The club's 2027 contest runs on its own site.
  Go to War Machines → https://warmachines.sdarc.net
  until 2027-12-31 (UTC)
```

`show`: the same block headed "Showing:", or "Lapsed on 2027-12-31; the home page doesn't show
it.", or "No notice set.", or "A notice is stored but isn't usable; the home page doesn't show it."

`clear`: "The notice is cleared; the home page no longer shows it."

The `--json` output carries `{ notice: HomeNotice | null, showing: boolean }`.

## Usage line

`SETTINGS_USAGE` gains `notice set|show|clear`.
