# Contract: Site frame and entrant pages (004)

**Single-page app:**
- Lives in `apps/web` and is served by the Worker's static assets. Unknown paths fall back to
  `index.html`; `/api/*` reaches the Worker first.
- Each page has one `h1`, which is focused after navigation, and a "Skip to content" link.
- The document title is `<page> · <club name> Worked All`.

## Frame (every page)

- Header (navy):
  - the club name from `GET /config` and "Worked All";
  - navigation: Contests, Account or Sign in;
  - a theme switch (System / Light / Dark, stored as `wa:theme`).
- Footer: a note that the site is open-source software (MIT licence). (The engine version is left
  out so the browser bundle doesn't include the rules engine.)
- The session-lost banner (`role="alert"`) offers sign-in and returns the entrant to the same page.

## Routes

| Path | Page | Contents |
|---|---|---|
| `/` | Placeholder home (006 replaces it) | Club name, open contests (from `GET /contests`) with links to enter, and Register / Sign in |
| `/register` | Register | Callsign field with a hint about the letter O and zero; Turnstile widget when configured; on success, KeyDialog with the password-manager form, then a "Remember on this device" option, then navigation to `?next=` or `/account` |
| `/signin` | Sign in | Callsign (`autocomplete="username"`) and key (`type=password`, `autocomplete="current-password"`), the remember option, and a link to recovery help. Rate-limit messages state the time until the next try |
| `/recover` | Recover | Callsign plus recovery code (`autocomplete="one-time-code"`), Turnstile when configured, then KeyDialog ("Your new access key") |
| `/account` | Account | Callsign, aliases and requests (request an alias, withdraw a request), entries (with links), sessions (sign out, sign out everywhere), replace key, download my data, and delete account (typed confirmation dialog) |
| `/contests/:id/enter` | Enter a contest | Title and status; the rule ("You can enter if …"); your eligibility and group; declaration choices (radio groups, locked ones shown with the reason); Enter / Save / Withdraw; links to the rules (006) |
| `*` | Not found | Message with links home |

## Behaviour

- Signed-out visits to `/account` or `/contests/:id/enter` go to `/signin?next=<path>`. Any
  declaration choices are kept in `sessionStorage` (`wa:pending-entry:<id>`) until the entry is
  saved.
- Errors are shown next to their field (`aria-invalid`, `aria-describedby`) or in a summary with
  `role="alert"`. The text comes from the API message, with the kit's hints as a fallback.
- Nothing relies on colour alone: states carry text or symbols ("Entered ✓", "Locked: chosen at
  your first upload").
- Without JavaScript, a `<noscript>` notice explains that a current browser is needed.
- No third-party fonts, scripts, images or analytics. Turnstile's script is injected only when
  `turnstileSiteKey` is present (FR-040).

## Theme tokens (`apps/web/src/theme.css`)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--wa-navy` | `#0B2545` | `#0B2545` | Header bar, headings (light) |
| `--wa-blue` | `#1D5FD1` | `#7FB0FF` | Actions, links, progress |
| `--wa-sky` | `#E8F1FC` | `#13325C` | Panels, stripes |
| `--wa-line` | `#C9DAF2` | `#2E4E7A` | Decorative dividers (too light for control borders) |
| `--wa-control` | `#5B6B85` | `#8FA6C7` | Input and control borders (≥ 3:1) |
| `--wa-white` (surface) | `#FFFFFF` | `#0E1B30` | Page background |
| `--wa-ink` (text) | `#1B2433` | `#F2F6FC` | Body text (≥ 7:1 on surface) |

Derived roles (`--wa-muted`, `--wa-focus`, `--wa-danger`, `--wa-ok`, `--wa-on-blue`) are fixed by
the contrast test. Values may be adjusted to pass it, and the master spec §9 table is updated to
match. Gold, silver and bronze are reserved for podiums (006/007).
