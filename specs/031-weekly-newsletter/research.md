# Research: Weekly club newsletter

Decisions for the plan. Each has the decision, why, and what else was considered. Sources for
Cloudflare and Groups.io behaviour are listed at the end.

## R1. Sending: the organiser-email binding, with HTML

**Decision**: Send through the existing optional `EMAIL` binding (024) and the same From address
(`ORGANISER_EMAIL_FROM`). Widen the `OrganiserMailer` type so a message can carry `html` as well as
`text`. The binding's structured form takes `{ to, from, subject, html, text }` and builds the
multipart message itself. A send that throws is classified by the existing `VERIFY_CODES`
(`E_RECIPIENT_*` → "needs verifying"), as for organiser email.

**Rationale**: FR-012 asks for the installation's own binding and no outside service. Organiser email
already handles "not set up", "unverified" and "failed". On the Free plan, sends to verified
addresses don't count against a quota.

**Alternatives**: an outside mail API, which the spec rules out (FR-012) and which needs a secret;
building MIME by hand, which the structured form makes unnecessary.

**To check while building**: that the binding sends `html` and `text` as `multipart/alternative`.
The quickstart's client checks cover this (FR-005c).

## R2. Settings: three keys in `settings`, the address audited without its value

**Decision**: Three setting keys:

- `newsletter.to`: the list address, normalised with `normaliseEmail` (024);
- `newsletter.quiet`: `'skip'` (the default) or `'short'` (FR-003);
- `newsletter.origin`: the site's address (`https://…`), taken from the organiser's own request when
  they set the list address (see R9).

Setting, changing or removing the address writes the audit action `newsletter.address` with detail
`{"set": true|false}` and never the address, as `organiser.email` does (FR-001). The quiet choice
writes `newsletter.settings`.

**Rationale**: one address for the installation is a site setting, not a per-organiser one. The
pattern (setting upsert plus audit row in one batch, with a reason) is 030's
`setQuietDaysStmts`.

**Alternatives**: a column on `organisers` (wrong owner: it belongs to the site, not a person); a
Worker variable (the spec wants organisers to set it on the Organiser page).

## R3. One row per week in a new `newsletter_issues` table

**Decision**: A table keyed by ISO week (`"2027-W09"`), holding the issue's state (`preparing`,
`prepared`, `held`, `sent`, `failed`, `skipped`), the organiser's note, the gathered figures as JSON,
the rendered subject, HTML and text, and who held or sent it and why. Rows older than 12 weeks are
deleted by the existing prune job.

**Rationale**: FR-009 asks for one stored row per issue. A primary key on the week makes "at most
once a week" (FR-010) a database guarantee: sending is a guarded `UPDATE … WHERE state IN
('prepared') AND week = ?` and only a run that changes one row sends. Two organisers pressing Send now
at once send one issue (edge case).

**Alternatives**: keeping only one row (loses the guard's history and the "sent last week" line on
the Organiser page); storing the issue in `settings` (no state machine, no guard).

## R4. One scheduled job, `newsletter`, in steps

**Decision**: A new entry in the five-minute job schedule (`refdata/jobs.ts` `SCHEDULE`), named
`newsletter`, after `snapshot`. It is due only when the `EMAIL` binding exists and `newsletter.to`
is set. Its timetable:

| When (UTC) | Step |
|---|---|
| Sunday 20:00 | Prepare this ISO week's issue: gather each section, one or two sections per run (`again: true` with a cursor naming the next section), then render. State `prepared` |
| any time an organiser changes the note | Re-render from the stored figures (no gathering): one statement read, one written |
| Monday 07:00 | Gather again, so the issue covers all of Sunday, then send unless `held`. State `sent` or `failed` |
| after a failure | One retry at the next run, then stop (US3 scenario 4) |

The Monday re-gather happens after the weekly rank snapshot (Monday 00:00 onwards, one contest per
run). "On the move" compares against an explicit week, not the latest snapshot (R6).

**Rationale**: the existing job runner already gives one heavy job per five-minute run, cursors,
retries and failure counts, within the 10 ms CPU limit. The Sunday preview is what members get, apart
from uploads made between Sunday 20:00 and midnight; the Organiser page says when the issue was last
gathered.

**Alternatives**: preparing only on Monday (no Sunday preview, against the spec's clarification);
never re-gathering (Sunday evening's uploads would fall between issues, because each issue covers an
ISO week).

**Migration**: adding a job name means rebuilding `job_state` to widen its CHECK (as 0003, 0004
and 0010 did) and adding `newsletter` to `JobName` in `packages/refdata/src/types.ts`.

## R5. Content comes from existing tables, with one new nullable column

**Decision**: each section reads what the site already records (FR-004), never `contacts`:

| Section | Source |
|---|---|
| The week in numbers | `activity_weeks` row `'*'` for this week and last (030) |
| On the move | `rank_snapshots` for last Monday's week against the current standings (`cachedStandings`) of each open scheme's main board |
| New on the board | this week's `activity` lines (006), at most 5 |
| Catch of the week | see R7 |
| Welcome | `entries.first_upload_at` in the week |
| Set complete! | `scores.completed_at` in the week, on boards with a completion target |
| Nearly there | 030's `nearlyThere(db, store, id, now)` for each open scheme |
| Coming up | the rules' dates (uploads close, scheme start and end, period ends) and secret reveal times in the next 14 days, from `contests.rules_json` |
| Results | `result_revisions` of kind `final` published in the week, with `award_results` and `fun_award_results` of that revision |
| Year on the Air | `wrapped_years.published_at` in the week (leads the issue, US2 scenario 4) |
| Leaderboards | the open schemes' ids and titles |

Each section is left out when empty and lists at most 5 members, then "and N more" with a link
(FR-006).

## R6. On the move: an explicit baseline week

**Decision**: compare each open scheme's main board's current standings with `rank_snapshots` for
`isoWeek(Monday 00:00 of the issue's week)`, the snapshot taken at the start of the week. Climbers
are those whose rank improved, biggest first; a new leader is named. If that snapshot is missing (the
job stopped), the section is left out (edge case).

**Rationale**: the public "movement" arrow uses the latest snapshot, which on Monday 07:00 is the new
week's. Naming the week keeps Sunday's preview and Monday's issue in agreement.

## R7. Catch of the week: a key on new activity lines, and point lookups

**Decision**: migration 0021 adds a nullable `key` column to `activity` (the credit's key on its
board), written by `activityStmts` from the deploy on. Catch of the week considers this week's lines
that have a key, at most 10, and for each counts the active entrants holding a credit with that key
on that board, with one query per candidate that uses the `credits` primary key
`(contest_id, player_id, board, key)` as point lookups (one row read per entrant). The line with the
fewest holders wins; ties go to the earliest line.

**Rationale**: the public countries list has no per-member counts, and the activity line has only a
label. Point lookups cost entrants × candidates rows: 300 × 10 = 3,000 at most (SC-003).

**Alternatives**: a scan of the contest's `credits` by key (80,000 rows for Scrabble 2026, against
SC-003); a new index on `credits(contest_id, board, key)` (a second copy of an 80,000-row table and a
write cost on every upload, for one weekly query); rarity among activity lines only (they keep 200
per contest, so the answer would be wrong for an active scheme).

## R8. HTML email: table layout, inline styles, in radio-kit

**Decision**: generic email-HTML building blocks go in radio-kit as `@sdarc/radio-kit/email`
(constitution VI): escaping, the 600 px centred shell with the colour-scheme meta, a header band, stat
tiles, section cards with a coloured left edge, table-cell progress bars and a bulletproof button with
VML for Outlook. Each returns a string. The newsletter's own layout (which sections, which words) stays
in the Worker (`apps/worker/src/newsletter/render.ts`), with a matching plain-text renderer.

Rules the blocks follow (FR-005, FR-005a, FR-005b, FR-005e):

- `role="presentation"` tables, inline `style` attributes, a `<style>` block only for extras (the
  phone media query, dark-mode tweaks);
- no SVG, no web fonts, no scripts; system font stacks;
- pictures are PNG or JPEG from the site's own address, absolute URLs, with `width`, `height` and
  `alt`; the logo is left out (the club's name shown instead) when it is WebP, which Outlook on Windows
  doesn't show;
- every figure is text; colours meet AA in light mode and stay readable when a client darkens them;
- total HTML under 100 KB, so Gmail doesn't clip it.

**Rationale**: nothing in the repository renders HTML email yet; the blocks are not club- or
contest-specific; radio-kit is the shared foundation. A radio-kit release (v0.8.0) needs the owner's
OK when it is tagged.

**Alternatives**: an email framework such as MJML (a large dependency, against "minimal
dependencies"); keeping the blocks in the Worker (against constitution VI).

## R9. Links need the site's address: stored when the list address is set

**Decision**: the Worker has no setting or variable for its public address (absolute URLs are built
from the request's origin, as the Year on the Air preview does). When an organiser sets the list
address, the route stores the request's origin as `newsletter.origin`. Every link and picture in the
email is built from it. Sending a test refreshes it.

**Rationale**: the scheduled job has no request. The organiser's request is same-origin checked
(`organiserWrite`), so the origin is the site's real address (a custom domain or workers.dev).

**Alternatives**: a new deploy variable from `WA_CUSTOM_DOMAIN` (deploy changes for every
installation, and installations without a custom domain have none); a separate setting the organiser
types (a chance to get it wrong).

## R10. Previewing on the Organiser page: its own document

**Decision**: the preview is served as its own HTML document from
`GET /api/v1/organiser/newsletter/preview` (organisers only), with a response header Content Security
Policy that allows inline styles and same-origin pictures only (`default-src 'none'; style-src
'unsafe-inline'; img-src 'self'`). The Organiser page shows it in a sandboxed `<iframe>` by URL, and
shows the plain-text version in a `<pre>`.

**Rationale**: the site's CSP (`style-src 'self'`) blocks inline styles, and a `srcdoc` frame
inherits it, so the email would look unstyled. A separate response can carry its own policy; the
sandbox (no scripts, no same-origin) keeps it inert.

## R11. Failures: a notice, and a line in the daily digest

**Decision**: a send that fails twice (R4) adds an organiser notice of a new kind `newsletter.failed`
(so `organiser_notices`' CHECK is widened in the same migration) and an audit row. The digest's
`siteAttention` gains an item while this week's issue is `failed`, so the daily organiser digest
mentions it (FR-011). Notices are shown on the Organiser page as today.

**Rationale**: today's notices appear only on the Organiser page; FR-011 also wants the digest. The
digest already re-sends only when its items change.

## R12. Verifying the list address with Cloudflare (setup guide)

**Decision**: the setup guide in `docs/OPERATIONS.md` gives the Groups.io steps, and the Organiser
page links to it when a test says "needs verifying":

1. In Groups.io, Admin › Settings › Message Policies: allow non-members to post, for a moment.
2. In Cloudflare, add the list's posting address as a destination address, so Cloudflare sends its
   confirmation email.
3. In Groups.io, open the pending message (Admin › Pending), click the link in it, then **Delete** it
   (not Reject). Nothing reaches members.
4. Turn the non-member setting back off.
5. Subscribe the site's From address to the list, with posting not moderated (or as a moderator for
   an announcement-only group) and delivery set to "No Email".
6. In Message Formatting, leave "Plain Text Only" and "Normalize HTML Emails" off, or the email loses
   its design.

It also says that Groups.io adds its own footer, and rewrites the From line to "… via Groups.io"
when the From domain's DMARC policy is strict.

**To check while building**: these steps against a test group before release (the spec's
assumption asks for this).

## Sources

- Cloudflare Email Service: pricing and limits, destination addresses, send bindings, Workers API
  (developers.cloudflare.com/email-service/…); Free-plan sending since the 2026-11-24 changelog.
- Groups.io owner's manual: message policy settings, pending messages, message formatting
  (groups.io/helpcenter/manual/ownersmanual/…).
- Email HTML practice: table layout, inline styles, PNG/JPEG only, VML buttons, Gmail's ~102 KB
  clipping, the `color-scheme` meta.
