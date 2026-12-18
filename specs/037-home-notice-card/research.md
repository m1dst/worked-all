# Research: Home notice card (037)

No item in the Technical Context needed clarification. These are the design choices, each read
against the code as it stands on 2026-12-17.

## R1. A setting, not a contest

- **Decision**: the notice is one installation setting, `home.notice`, in the existing `settings`
  table. It is not a row in `contests`.
- **Rationale**: the owner's decision on 2026-12-17 (spec, Background). A contest row brings
  Enter, entries, leaderboards and entrant counts. It also feeds the Hall of Fame, the history
  archive, the newsletter and Year on the Air, and every one of those would have to learn to hide
  it. Principle III also rules it out: a contest MUST be a real rules document.
- **Alternatives considered**: a placeholder contest with `status = 'published'` (rejected, as
  above); a new `notices` table holding several notices (rejected: the spec allows one, and a
  table needs a migration for no gain).

## R2. Served in `GET /config`, not `GET /home`

- **Decision**: `/config` returns `notice` alongside the club's branding. The home page reads it
  from the app's config, which is already loaded.
- **Rationale**:
  - `/config` already calls `loadSettings` on every request, with `Cache-Control: no-store`
    (radio-kit's `jsonResponse` default). A change therefore shows on the next page load with no
    cache to bust, which meets FR-004 with room to spare.
  - It adds no request and no query: the `settings` read is one small indexed `SELECT` that
    already runs (SC-005).
  - `/home` is cached by `cachedJson` under a version key built from contest and board versions.
    A settings change does not move that key, so the notice would need a new version input or
    would lag behind for up to the cache's life.
- **Alternatives considered**: adding `notice` to `/home` with the settings row's `updated_at` in
  the version key (rejected: more moving parts for the same result).
- **Cost**: the notice adds at most about 500 bytes to `/config`, and only while one is set.

## R3. The last day is checked on the server

- **Decision**: `loadSettings` keeps the stored notice whole. The `/config` handler leaves `notice`
  out (sends `null`) once the request time is after the end of its `until` day in UTC.
- **Rationale**: one clock (the Worker's) decides, so every visitor sees the same thing whatever
  their device's clock says. The organiser's `show` command uses the same function, so it can say
  "lapsed on 2027-12-31".
- **Alternatives considered**: checking in the browser (rejected: devices with a wrong clock would
  differ); a cron job that deletes the setting (rejected: it writes for no reason, and the audit
  trail would show a change nobody made).

## R4. One pure check shared by the CLI and the Worker

- **Decision**: `parseNotice(value: unknown): HomeNotice | null` in `apps/worker/src/settings.ts`,
  next to `parseInvite` and `parseMusic`. It trims each field, applies the limits in FR-002 and
  uses the kit's `isValidClubUrl` for the address. `noticeProblem(input)` gives the CLI a message
  that names the field at fault. `noticeShowing(notice, now)` applies the last day.
- **Rationale**: the same pattern as 021's invitation and 033's music. A value edited by hand in
  the database that fails the check is ignored (spec, Edge Cases), as `parseInvite` does.
- **Alternatives considered**: putting the check in radio-kit (rejected: notices are Worked All's
  product logic, Principle VI).

## R5. The organiser command

- **Decision**: `settings notice set|show|clear` in `scripts/entrants/commands.ts`, with named
  options rather than positional ones:
  `settings notice set --title "…" --text "…" --url <url> [--link-text "…"] [--until YYYY-MM-DD] --reason "…"`.
  Writes go in one `db.batch` with an audit row (`settings.notice` and `settings.notice-clear`),
  as `addressSetting` does.
- **Rationale**: five values do not read well as positional arguments; `parseArgs` already
  collects `--name value` options. Setting replaces the whole notice, so there is never a half-set
  notice.
- **Alternatives considered**: one command per field (rejected: a notice could be shown with an
  old title and a new address in between).

## R6. The card

- **Decision**: a `NoticeCard` component, rendered as the first `<li class="card">` of the home
  page's `ul.cards`.
  - The title is a plain `h3`, not a link, so the card does not lift on hover. Under the
    "clickable all over" rule (styles.css, owner 2026-12-13), only a card whose heading is a link
    lifts. The one link is the button-styled link at the bottom, which matches "Enter …" on
    contest cards.
  - The label "On another site" is a `p.tag`, like "Opens …" and "Uploads closed" on contest cards.
  - The link opens in the same tab with `rel="noopener noreferrer"`, and `aria-describedby` points
    at the label, so a screen reader hears "Go to War Machines, On another site".
  - No new colours: it uses the existing card and tag tokens.
- **Rationale**: FR-006 and FR-007 with the components already there. Opening in the same tab is
  the ordinary behaviour for a link to the club's own other site (QRZ links open a new tab because
  they are a side trip).
- **Alternatives considered**: making the heading the link (rejected: two links to one place, or a
  card whose only text link is its heading, with the "Go to" wording lost); a new tab (rejected,
  as above).

## R7. Empty-list wording

- **Decision**: while a notice shows and `contests` is empty, the line reads "There are no Worked
  All contests to enter at the moment." With no notice, the wording is unchanged. The line moves
  from before `ul.cards` to after it, so it follows the card.
- **Rationale**: FR-008; keeps the existing home tests valid (SC-003).

## R8. Recording the decision

- **Decision**: ADR `docs/decisions/0040-home-notice-not-a-contest.md` records R1 and R2.
- **Rationale**: the constitution's workflow asks for an ADR for a significant design decision.
  The next contest held elsewhere should not reopen the fake-contest idea.
