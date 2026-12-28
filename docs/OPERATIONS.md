# Running a season: the organiser's runbook

This runbook covers each step of a Worked All season and what to do when something goes wrong.
Every command runs on your own computer from the Worked All folder. Add `--env remote` to work on
the club's live site; without it, a command works on your local copy.

```text
npm run admin                       # every group of commands, one line each
npm run admin -- help <group>       # a group's commands and their arguments
npm run admin -- status             # what needs attention, on one screen
```

Options that work everywhere:
- `--env local|remote`: which database to use. The default is local.
- `--as <your name>`: your name, recorded in the audit trail.
- `--reason "…"`: required for every change, and recorded with it.
- `--yes`: skips the "Continue?" question. It never skips typing a contest or database name.
- `--json`: machine-readable output.

Before changing the live site, a command names the database and asks you to confirm.

The detailed guides are still the reference for each area:
[reference data](reference-data.md), [entrants](entrants.md), [scoring](scoring.md),
[past results](archive.md) and [results](results.md).

## The season calendar

### Before the contest opens (a month ahead)

1. **Back up** the live site before you change anything:
   ```text
   npm run admin -- backup --env remote --encrypt
   ```
2. **Create next year's rules from this year's**, or start something new from the
   [scheme library](scheme-library.md) (parks, summits, distance, fields, zones, satellites,
   special events, a club net ladder, Alphabet Soup, monthly challenges, Callsign Bingo). The file is written to
   `data/private/contests/`, which git ignores: a club's own contests are its data, not part of
   the code.
   ```text
   npm run admin -- contest new --from wae-2027 --id wae-2028
   ```
3. **Edit the file if needed, then check it.** Every problem is listed with where it is. To
   design a new scheme, or try changes against logs as you edit, use the
   [rules playground](playground.md) (`npm run playground`, or `/playground` on the site); its
   "Download" gives a file these commands take unchanged.
   ```text
   npm run admin -- contest check data/private/contests/wae-2028.json
   ```
4. **Read the rules page exactly as entrants will see it:**
   ```text
   npm run admin -- contest rules data/private/contests/wae-2028.json --env remote
   ```
5. **Try the rules on real logs** (optional). This writes nothing anywhere:
   ```text
   npm run admin -- contest preview data/private/contests/wae-2028.json --logs data/private/logs --env remote
   ```
6. **Register it as a draft**, then **publish** it when you're ready. Publishing asks you to
   confirm, and fixes the rules: later changes need an audited amendment.
   ```text
   npm run admin -- contest draft data/private/contests/wae-2028.json --reason "2028 season" --env remote
   npm run admin -- contest publish wae-2028 --reason "Rules agreed at the AGM" --env remote
   ```
   The contest opens by itself at its start time.

   **A Callsign Bingo contest** (such as one from the `bingo-2028` preset, ADR-0018):
   - Publishing creates its secret seed and prints the card fingerprint. The fingerprint is on the
     rules page from then on. The seed stays secret until uploads close, and then appears on the
     rules page and at `/contests/<id>/cards`, where anyone can check every card.
   - A draft has no seed. Its previews draw cards from `PREVIEW-SEED` and say the real cards will
     differ.
   - Its card can't be amended once published (the size, free square, lines, points or what is
     collected): that would change every card. Its text and awards can be.
   - To check the cards at any time (the seed is printed only after uploads close):
     ```text
     npm run admin -- contest cards bingo-2028 --env remote
     npm run admin -- contest cards bingo-2028 --callsign G4ABC --env remote
     npm run admin -- contest cards bingo-2028 --verify --env remote
     ```
     `--verify` recomputes every stored card from the seed and the members frozen at publish. It
     exits 1 and names any card that differs.
   - If `admin status` reports BINGO_SEED_MISSING, register the contest again with its current
     status (`npm run refdata -- contest register <file> --status <status> --reason "…"`). That
     creates the seed. It never replaces an existing one.

   **A monthly contest** (the `monthly-2028` preset, ADR-0017) counts something different each
   month. The rules page has a "What counts in" section per month. Each month has its own board,
   and "The year" adds the months up. November's UK counties come from the County value entrants
   give when they upload.
7. **A week before it opens, run the launch check.** It only reads, and it lists everything the
   first day needs, each with ✓, ! (a warning), ✗ or ? (it couldn't check), and the command that
   fixes each problem:
   ```text
   npm run launch-check -- --contest wae-2028
   ```
   It checks:
   - the site's health and version, migrations and the Worker's secrets (as `doctor` does);
   - the country file (✗ if none, ! if older than 30 days);
   - the members and invited lists, with their counts;
   - the club name and registration mode;
   - the contest: published before its start, open after it, and its dates for you to confirm;
   - a backup from the last **7 days** (stricter than `admin status`'s 30: launch is the moment
     for a fresh one);
   - the recovery bookmark from the last deploy;
   - the custom domain, if you use one (a warning before the start, ✗ after);
   - the GitHub secrets and variables, by name only (`gh` must be installed and signed in;
     otherwise "?").

   It exits 1 while anything blocking fails. `--at 2028-01-02T00:00:00Z` checks as if it were
   that time, `--json` gives the result as data, and `--local` checks your local database
   instead (no Cloudflare or GitHub call). Against a real account it is an owner-approved step
   ([LAUNCH.md](LAUNCH.md)).
8. **Rehearse the season** (maintainers, before each season and after any big change). This runs
   the whole of WAE 2027 on a fresh local installation, by a test clock, from install to a
   restored backup, and writes a step-by-step report to `test-results/rehearsal/report.md`:
   ```text
   npm run rehearse
   ```
   Every callsign, log and list in it is synthetic (`tests/rehearsal/fixtures/`). CI runs it
   after the end-to-end tests.
9. **Re-check the product's acceptance** (maintainers, before launch and after big changes):
   `npm run acceptance` re-runs the checks behind WORKED_ALL_SPEC §13's nine criteria and prints
   the status of each ([ACCEPTANCE.md](ACCEPTANCE.md)). Two decisions in it are the owner's:
   accepting AC2's exception (no WAE 2025 data exists), and the manual keyboard and screen-reader
   pass for AC8.

### During the season (weekly)

- **Read the season watch's notice.** You don't need to check the status by hand: a daily check
  opens a "Season watch" issue in the club's GitHub repository when something needs you, and
  closes it once everything is dealt with. See "The season watch" below. To look yourself at any
  time, lines that need you start with "Action:":
  ```text
  npm run admin -- status --env remote
  ```
- **Confirm country-file updates** when status says one is waiting. See "The country file changed"
  below.
- **Confirm held members syncs.** A sync that would remove many members waits for you:
  ```text
  npm run admin -- members confirm <run> --reason "Checked against the membership secretary's list" --env remote
  ```
- **Deal with alias requests:**
  ```text
  npm run admin -- aliases pending --env remote
  npm run admin -- aliases approve <request-id> --reason "Same operator" --env remote
  ```
- **Glance at Activity** on the organiser page: who has gone quiet, and which schemes are busy.
- **Amend the rules** only if the committee decides to. See "The rules need changing" below.
- **Back up once a month**, and before any risky change.

### When it closes

The contest closes by itself at its end time. Uploads stay open until the uploads-close time, and
then judging starts. Take a backup once uploads have closed:

```text
npm run admin -- backup --env remote --encrypt
```

### Results night (judging)

```text
npm run admin -- results status wae-2027 --env remote
npm run admin -- results adjust wae-2027 points G4OED overall -10 --public "Duplicate contacts" --reason "Log check" --env remote
npm run admin -- results awards wae-2027 --env remote
npm run admin -- results finalise wae-2027 --reason "Results agreed by the committee" --env remote
```

Finalising publishes the results and the certificates. [results.md](results.md) explains each
step.

### After the season

- Corrections are made with `results correct`. Each one publishes a new revision and keeps the
  earlier ones.
- Past results from before this site go in the archive (see [archive.md](archive.md)).
- **Take a final backup** and keep a copy off your computer, for example on the club's shared
  drive. Encrypt it if it leaves your computer.

## The season watch

Feature 015. The site watches itself, so nothing waits for you to remember to look.

- **Every day at about 06:00 UTC**, a scheduled GitHub run (`.github/workflows/watch.yml`) reads
  the site's status, read only, and keeps **one notice issue**, "Season watch: N things need you",
  in the club's repository:
  - it opens when something needs you, and GitHub tells you (its usual notifications);
  - a **new** problem adds a comment, which tells you again;
  - a problem that goes away just disappears from the notice, with no alert;
  - when nothing is left, it comments "Resolved" and closes the notice.

  The same problem for a week is one notice and one alert, not seven. If you close the notice
  while a problem remains, the next check opens a new one.
- **Every Monday at about 07:00 UTC** it adds a comment to the year's "Season summary" issue: for
  each open contest (and any whose uploads closed in the last four weeks), entrants, uploads and
  contacts this week and in total, and the days to close; then one health line: the country file,
  the last backup, and the busiest day's share of the daily write allowance (flagged ⚠ at 80 %).
  Committee members can watch that issue.
- **Counts and codes only.** Nothing the watch sends has a callsign, name, email or log in it. If a
  text ever looks as if it does (for example a contest named after a callsign), the watch sends a
  fixed "withheld" notice instead and asks you to run it on your computer.

**What each notice line means, and what to do:**

| Code | Means | Do |
|---|---|---|
| `jobs-stopped` | The scheduled jobs haven't run for over an hour | "The scheduled jobs stopped" below |
| `job-failing:<job>` | A job failed 3 runs in a row; the reason is shown | the command shown; for `members-sync`, check the sheet address |
| `contest-overdue:<id>:<to>` | A contest missed a time-based step | `npm run admin -- results advance <id> --env remote` |
| `uploads-paused` | Today's write allowance is used up | nothing: uploads reopen at midnight UTC |
| `country-staged:<marker>` | A country-file update waits for you | "The country file changed" below |
| `country-none` | No country file yet | `npm run refdata -- country check --env remote` |
| `members-held` | A members sync is held for confirmation | `npm run admin -- members confirm <run> --env remote` |
| `aliases-waiting` | Alias requests are waiting | `npm run admin -- aliases pending --env remote` |
| `backup-none`, `backup-stale` | No backup, or none for 30 days | `npm run admin -- backup --env remote --encrypt` |
| `bingo-seed:<id>` | A Bingo contest has no seed | register it again, as the line says |
| `site-unreadable` | The watch couldn't read the site | `npm run doctor`; check the Cloudflare token |
| `watch-withheld` | The text looked like personal data | `npm run watch -- --print` on your computer |

**By hand:** `npm run watch -- --print` shows today's notice and sends nothing;
`npm run watch -- --print --summary` shows this week's summary; `npm run admin -- summary --env remote`
gives the same counts as text. "Run workflow" on the Season watch workflow does the same on GitHub
(`print`, `check` or `summary`).

**Switching it off:** set the repository variable `WA_WATCH` to `off`; delete it to switch the watch
back on. Without the Deploy secrets the watch does nothing and says so.

**Keeping it running:** GitHub switches off scheduled runs in a public repository after 60 days
without activity. Each watch run re-enables itself to prevent that. If "Season watch" ever shows
as disabled under the repository's Actions, enable it there. `npm run launch-check` reports whether
the watch is on.

## Organisers in the site

Feature 024. Committee members can run the season from the website, without Cloudflare access or a
copy of the code.

**Making organisers.** An organiser is a registered entrant with the organiser role. Make the first
one on the command line, after they've registered on the site:

```sh
npm run admin -- organisers add <CALL> --reason "first organiser" --env remote
npm run admin -- organisers list --env remote
```

From then on, any organiser can make another registered entrant an organiser, or remove one, on the
organiser page (`/organiser`). Each change asks for a reason and the callsign typed again, goes in
the audit trail, and is shown to every organiser (and emailed, where email is set up). The site
won't remove the last organiser, and the last organiser can't delete their own account from their
account page either: make another organiser first. The command line always can, which is how you recover from a lost
or compromised key:

```sh
npm run admin -- organisers remove <CALL> --reason "…" --force --env remote
```

A removal takes effect on that person's next request. Deleting an account removes the role too.

**What organisers do in the site.** Signed in, an organiser sees an "Organiser" link with the number
of things waiting (the same list as the season watch). The organiser page handles:

- **Alias requests:** approve or reject, with a reason.
- **Held members syncs:** see what would be added and removed, then apply it or set it aside (the
  list stays as it was; tomorrow's sync plans again). On the command line, `members reject <run>`
  does the same.
- **Recovery codes:** for an entrant who lost their key, once you've checked it's them. The code is
  shown once.
- **Contests:** paste or upload a rules file. The site shows every problem and previews the rules
  page. Save a draft, publish it (type the contest id), amend a published, open or closed contest
  (it shows how the rules page changes), make a timed step the scheduled job missed, and add or undo
  adjustments in judging.
- **Your email:** an address for the daily digest (below).
- **Activity** (feature 030), linked from the organiser page: how the season is going (members
  taking part, who uploaded in the last 7 and 30 days, this week against last), each scheme with
  its trend, the member list (Active, Gone quiet, Entered never uploaded, Not registered), the
  Free plan's rows written today, and who is 1 or 2 short of a whole set or a full bingo card.
  "Gone quiet" is 30 days without an upload unless changed there, with a reason, or with
  `npm run admin -- settings quiet-days <days> --reason "…"`. Downloading the member list as CSV is
  recorded in the audit log.

Every action is audited with the organiser's callsign and reason, exactly as the same command does.
The site and the command line run the same code.

**What stays on the command line:** finalising and correcting results (they rebuild a whole contest,
too much for one request on the free plan; the contest page shows what blocks finalising and the
command), the amendment's projected standings (`contest amend`), backups and restores, the country
file, the members sheet set-up and the installation's settings.

**Email for organisers (optional).** Without it the site works and the organiser page says email
isn't set up. The site sends through [Resend](https://resend.com)'s API (ADR-0036), as the club
website's contact form does. To switch it on:

1. In Resend, verify the sending domain (the club's domain or a subdomain) by adding the SPF and
   DKIM records it gives you in Cloudflare DNS. If the club website already sends through Resend,
   the domain is verified already.
2. Create a Resend API key with **sending access** only (a separate key from the website's, so either
   can be revoked alone). Store it as a Worker secret, typed in, never pasted into a file or chat:
   `npx wrangler secret put RESEND_API_KEY`, which prompts for the value.
3. Choose a sender address on that domain, for example `worked-all@<that domain>`. Set the
   repository variable `WA_ORGANISER_EMAIL_FROM` to it (Settings → Secrets and variables → Actions →
   Variables), or set it in your shell for `npm run deploy`. It takes effect at the next deploy.
4. On the organiser page, add your address and press "Send a test".

Resend's free plan sends 100 emails a day and 3,000 a month, to any address. The site sends a few a
day at most.

*Cloudflare instead.* Set the repository variable `WA_EMAIL_SERVICE` to `cloudflare` and leave
`RESEND_API_KEY` unset: the deploy adds Cloudflare's `send_email` binding. Onboard the sending domain
for Cloudflare **Email Service**. On the free plan it delivers **only to verified addresses**: add
each organiser's address (and the newsletter's list) under Email Service → Email Routing →
Destination addresses, where Cloudflare emails it a link to verify. Until then the page says
Cloudflare won't deliver yet.

Organisers then get **at most one email a day** (about 07:00 UTC) when something new is waiting,
and nothing on days with nothing new. They also get a note straight away when the organiser list
changes. Emails hold counts, kinds and callsigns only. Addresses are stored only for organisers.
They're shown masked to other organisers, included in the organiser's data download, never written
to the audit trail, and deleted when the role or the account goes. A failed send shows as a notice
on the organiser page. The season watch carries on as before.

## Weekly newsletter

Feature 031. Every Monday at 07:00 UTC the site emails a round-up of the week to the club's mailing
list: the week in numbers, who is on the move, new countries on the board, the catch of the week,
first uploads, completed sets, who is nearly there, what's coming up, and new results. Each part
appears only when it has something to say. The site emails one address, the list's. It never holds
a member's own address.

**What it needs.** Email set up for the site (as for organiser email, above), and the list's
posting address. With Groups.io, the site's From address must be allowed to post (below).

**Setting it up.** On the Organiser page, open *Weekly newsletter*, then *Set it up*:

1. Enter the list's posting address (for Groups.io, `yourgroup@groups.io`) and a reason, and Save.
2. Press *Send test*. "Delivered." means it's working. With Cloudflare's binding, "Cloudflare needs
   to verify this address first" means: verify the list (below), then send another test.
3. Choose what a quiet week does: send nothing (the default), or a short issue with what's coming up
   and the leaderboards.

From then on the issue is gathered on Sunday at 20:00 UTC. Organisers can preview it on the
newsletter page, add a note for the top of it, hold it, or send it straight away. On Monday at 07:00
UTC the figures are gathered again and it goes to the list once. If sending fails twice, the issue
is marked failed, and the organiser notices and the daily digest say so.

`npm run admin -- newsletter show` shows the settings (the address masked) and this week's issue.
`npm run admin -- newsletter preview [--week 2027-W09]` writes a week's issue to
`data/private/newsletter-<week>.html` (and `.txt`) without storing or sending anything.

### Letting the site post to a Groups.io list

1. Subscribe the site's From address (`WA_ORGANISER_EMAIL_FROM`) to the group, with its posts not
   moderated (or make it a moderator if the group is announcement-only) and its delivery set to
   **No Email**.
2. In **Admin › Settings › Message Formatting**, leave **Plain Text Only** and **Normalize HTML
   Emails** off, or the newsletter loses its design.

### Only with Cloudflare's binding: verifying the list without emailing every member

Cloudflare's free plan delivers only to addresses verified in the account, and verifying sends a
confirmation email to the address, here the whole list. With Groups.io you can catch it first:

1. In Groups.io, **Admin › Settings › Message Policies**: allow non-members to post, and make sure
   messages from non-members are moderated. This is for a moment only.
2. In the Cloudflare dashboard, **Email › Email Routing › Destination addresses**: add the list's
   posting address. Cloudflare sends its confirmation email.
3. In Groups.io, **Admin › Pending**: open the held message from Cloudflare, click the verification
   link in it, then **Delete** the message (not Reject). Nothing reaches the members.
4. Turn the non-member setting back to what it was, then press *Send test* again.

Groups.io adds its own footer to every message, with the unsubscribe link, so the newsletter has
none of its own. If the From address's domain has a strict DMARC policy, Groups.io shows the sender
as "… via Groups.io". That is normal.

## QRZ logbook keys

Feature 032. Members can pull their contacts from their QRZ.com logbook instead of exporting a
file. Each linked logbook's API key is kept in one of two places:

- **On the member's device** (always available). The site never stores the key; the browser sends
  it with each pull, through the site, to QRZ.
- **On the site**, sealed with the Worker secret `QRZ_KEY_SECRET`. The scheduled job pulls each
  kept key once a day at its own time, and checks once a week for records deleted on QRZ. It makes
  at most 2 QRZ requests a run, and waits while uploads are paused.

**The secret.** `npm run setup` sets `QRZ_KEY_SECRET` on a new install. On an existing site, until
it is set, members can keep keys only on their devices (`npm run doctor` gives advice). To turn
keeping on the site on, set 32 random bytes, base64, as the secret, never pasting it anywhere else:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" | npx wrangler secret put QRZ_KEY_SECRET
```

If keys are kept on the site and the secret goes missing, the doctor reports a failure: the daily
pulls can't run until it is back.

**Status.** `npm run admin -- qrz status [--env remote]` counts links by where the key is kept and
whether they're paused, kept keys more than 3 hours overdue, keys QRZ has refused for over a week,
and the last day's pulls. It names no member. The season watch and the organiser page show the
overdue and refused counts too.

**Changing the secret.** Keys are re-sealed from the old secret to the new one:

1. `npx wrangler secret put QRZ_KEY_SECRET_OLD` with the current secret's value, and
   `npx wrangler secret put QRZ_KEY_SECRET` with a new one (as above). The Worker opens keys with
   either while this is under way.
2. In a shell with both set as environment variables (or let the command ask, hidden):
   `npm run admin -- qrz rotate-secret --env remote` for a dry run, then again with `--yes`. It works
   50 keys at a time and stops at any key that opens with neither secret.
3. `npx wrangler secret delete QRZ_KEY_SECRET_OLD`.

**When QRZ refuses a key**, its link is paused and the member sees why on their Account page, with
a box to give the key again. Deleting an account deletes its links and kept keys at once.

## What to do when…

### The scheduled jobs stopped

The notice says "scheduled jobs have not run since …". Scoring, closing contests and country-file
checks all wait for them.

1. `npm run doctor`: it checks the Worker is deployed and the database is reachable.
2. In the Cloudflare dashboard, the Worker's **Settings → Triggers** should show the cron
   `*/5 * * * *`. A deploy (`npm run deploy`) puts it back.
3. If the jobs run but fail, the notice shows `job-failing:<job>` with the reason instead.

### An entrant says their upload failed

1. Check the status for paused uploads. Uploads pause for the rest of the day when the site has
   used 70% of the Free plan's daily writes:
   ```text
   npm run admin -- status --env remote
   ```
   If they're paused, ask the entrant to try again after midnight UTC.
2. Look at the entrant's account and entries:
   ```text
   npm run admin -- entrants show G4OED --env remote
   ```
3. If contacts are missing from their score, ask them to run the preview on their upload page.
   It explains each contact that doesn't count. For one contact, ask for its fingerprint (shown
   on their page):
   ```text
   npm run admin -- scoring explain wae-2027 G4OED <fingerprint> --env remote
   ```
4. Tell the entrant what you found.

### The country file changed

The site checks for new country files itself. When status says an update is waiting:

```text
npm run admin -- country versions --env remote
npm run admin -- country diff <old version> <new version> --env remote
```

Read the diff. Then apply the update with `country check --env remote`, or leave it if the change
looks wrong and ask on the club's list first. Open contests are re-scored automatically, and
status shows the re-scoring until it finishes. [reference-data.md](reference-data.md) has the
details.

### A member asks to recover their account

Check it's really them, for example from their club email address. Then issue a one-time
recovery code and send it to them privately:

```text
npm run admin -- recovery issue G4OED --reason "Lost key; confirmed by email" --env remote
```

### A member asks for their account to be deleted

In the site: Organisers, then Accounts. Open the callsign and choose Delete account. The dialog
lists what is removed and which contests are rescored; type the callsign and give a reason. Or on
the command line:

```text
npm run admin -- entrants delete G4OED --confirm G4OED --reason "Asked by email on 3 March" --env remote
```

This withdraws them from contests that aren't final and removes their keys and sessions. Final
results already published keep their place, and the callsign stays reserved
([entrants.md](entrants.md)). If they also want to leave published results, see the next
section. Tell them when it's done.

The same page suspends and restores an account (`entrants suspend|restore` on the command line).
Neither the page nor the commands change who is an organiser: the page refuses your own account and
any organiser's, so remove the role first on the organiser page. Every suspend, restore and delete
leaves a notice on the organiser page; one made in the site also emails the organisers, and one
made on the command line reads "… from the command line" and sends no email (ADR-0042).

### A member wants another of their callsigns shown (040)

Usually after a licence upgrade: they registered as 2E0WHQ, M9WHQ is an approved alias, and they
want M9WHQ on the boards. They can do it themselves on their account page ("Make this my main
callsign"), once a day. To do it for them, in the site: Organisers, then Accounts. Open the account
(either callsign finds it) and choose "Make main callsign" beside the alias, with a reason. Or on
the command line:

```text
npm run admin -- aliases primary 2E0WHQ M9WHQ --reason "Licence upgrade, asked by email" --env remote
```

The callsign must already be an approved alias; approve it first if not. What happens:

- The boards, their entrant page and Year on the Air show the new callsign within a minute. The
  old entrant link redirects. Published results keep the callsign they were published with.
- The old callsign becomes an approved alias. Both sign in with the same key, and list entries
  under either count, so they stay eligible and in the same group.
- Their open contests are re-scored. Re-uploading the same log doesn't count contacts twice.
- When an organiser makes the change, the member sees a notice on their account page until they
  dismiss it, and the organisers get an email (from the site) and a notice. Organisers have no
  daily limit.

To undo it, switch back the same way. `entrants show` finds an account by any of its callsigns
and shows its main callsign.

**After the 040 deploy, once:** the first scheduled run re-scores every open, closed or judging
contest, because club lists now count approved aliases. Each contest's changelog says so and,
once the re-score finishes, how many entrants' totals changed. Draft and final contests aren't
touched. It doesn't repeat (setting `scoring.alias-lists-040`).

### A member asks to be removed from past results

For a table in the archive (results from before this site):

```text
npm run admin -- archive remove-row <scheme id> <table> G4OED --reason "Asked by email" --env remote
```

For a contest this site finalised, use a correction. [results.md](results.md) explains how.

### A past contest should be re-run from members' logs

When a contest ran somewhere else (an earlier scoring service, a spreadsheet) and the club holds the
members' logs, the site can re-run it: entrants, entries and contacts go in as if each member had
uploaded them, then the contest goes through results night like any other (spec 025).

1. **Put the source in a private folder**, for example `data/private/scrabble-2026/`
   (git-ignored, never committed):
   - `entrants.json`: `[{ "callsign": "M0KYB", "group": "SWINDON" }, …]`. `group` can be left out
     when the contest takes groups from its lists. Give `declarations` only if the contest has them.
     A member who logged under another callsign gets `"aliases": ["F5ABC"]`: a log named for the
     alias (`log-F5ABC.adi`) joins their entry, and the import approves the alias on their record,
     audited. It's refused if someone else already holds that callsign.
   - `log-<CALLSIGN>.adi`, one or more per entrant (`log-M0KYB.adi`, `log-M0KYB-2.adi`).
   - Optional: the results published at the time, `[{ "callsign", "period" (or "month"), "score" }]`.
2. **Put every entrant on the lists** the contest's entry rule names (members, invited) before
   anything else. Eligibility is checked for each entrant and isn't skipped for the organiser.
3. **Dry run before registering.** This writes nothing, and the files never leave your computer:
   ```text
   npm run admin -- contest rerun --rules contests/presets/scrabble-2026.json --from data/private/scrabble-2026 --dry-run --expect data/private/scrabble-2026/league.json --env remote
   ```
   It lists each entrant, the contacts it would store and refuse, the writes and runs it needs, the
   scores, and how they compare with the published results. Fix anything it lists before going on.
4. **Register the contest open, then move it to judging.** The site records the reference-data
   versions when a contest opens:
   ```text
   npm run admin -- contest register contests/presets/scrabble-2026.json --status open --reason "Re-run 2026" --env remote
   npm run admin -- results advance scrabble-2026 --reason "Re-run 2026" --env remote
   ```
5. **Take a backup** (`npm run admin -- backup --env remote`), then **import**:
   ```text
   npm run admin -- contest rerun scrabble-2026 --from data/private/scrabble-2026 --reason "Re-run 2026 from the members' logs" --env remote
   ```
   It asks first. Each day it stops before the site's upload guard (70,000 rows written) and
   exits with code 4: **run the same command after 00:00 UTC** to carry on. Scrabble 2026's 41,000
   contacts take **three days**: about 164,000 rows, half of them the winning credits. Each run
   takes seconds. A run that finds nothing left to do writes almost nothing, so running it again is
   safe. The last run rebuilds the contest. To put a note on its Overview and Results tabs, give
   one with `--note "…"`; without it, no note is shown.
6. **Results night as usual:** adjustments, awards, `results finalise`.

Members' records are created **without an access key**. A member claims theirs with an organiser
recovery code (`npm run admin -- recovery issue M0KYB --reason "…" --env remote`), as in "A member asks
to recover their account" above. If a member asks to be left out, remove them before finalising with
a judging adjustment (disqualify); after it, use a correction.

### Giving fun awards

Unofficial fun awards (spec 026; [what they are](results.md#fun-awards)) are off for every contest
until you switch them on. They're worked out on your computer, never in a request.

1. **Switch on** while the contest is open, closed or judging, leaving out any you don't want:
   ```text
   npm run admin -- results fun wae-2027 on --reason "Fun awards for 2027" --env remote
   npm run admin -- results fun wae-2027 on --leave-out night-owl --reason "…" --env remote
   ```
   The organiser's contest page shows the setting read-only.
2. **Preview** on results night, before finalising. It writes nothing:
   ```text
   npm run admin -- results fun wae-2027 --env remote
   ```
   It lists each award's winners and figures, the runners-up, and any award not given with the
   reason.
3. **Finalise** as usual. `results finalise` shows the fun awards with the official ones and stores
   them with the revision. Once final, the setting can't change; a correction works them out again.
4. **Print all** from the Results tab's "Print all fun certificates" link
   (`/contests/wae-2027/fun-certificates`): one A4 landscape page each.

### The rules need changing during the season

Only published, open or closed contests can be amended. In judging, use adjustments; once final,
use corrections.

The exception is the **wording** alone: the rules page's `text` (aim, notes) and `tagline`. Nothing
reads them to score, so they can change in any status except draft, including judging and final.
The command shows the rules-page diff and asks for the typed contest id as usual. Nobody is
re-scored, the stored scores keep their totals, and the changelog says "Rules amended: Rules text
changed". Any other change in the same file is refused in judging and final.

1. Edit a copy of the rules: start from `contest rules` output or your file in
   `data/private/contests/`.
2. Run the amendment. It shows:
   - every change;
   - the rules page's changed lines;
   - how each entrant's rank and total would move, and who would win each award.

   Nothing changes until you type the contest's id.
   ```text
   npm run admin -- contest amend wae-2027 data/private/contests/wae-2027.json --reason "4m added at the AGM" --env remote
   ```
3. The amendment is recorded with the old and new rules. "Rules amended: …" appears on the rules
   page, and every entrant is re-scored over the next few minutes (`status` shows progress).
   Add `--now` to re-score at once from your computer.

### Results need correcting

See [results.md](results.md): adjust, check with `results awards`, then `results correct`. Each
correction is a new revision. The published one never changes.

### Filling in month detail for contests scored before 034

Month tables show each entrant's contacts, bonus counts and best contact (034). Contests scored
after the deploy get this as uploads are scored. For one scored before it, such as Scrabble 2026,
fill it once. Take a backup first, then preview, then write. Writing needs the owner's OK, like
every write to the live site:

```sh
npm run results -- detail scrabble-2026 --env remote
npm run results -- detail scrabble-2026 --apply --reason "Month detail for 034" --yes --env remote
```

It fills only the detail: no total, place, award, certificate or published revision changes, and it
writes one audit entry. It refuses while scoring is in progress. Running it again finds nothing to
fill. `--all` does every contest that isn't a draft.

### You've lost a backup passphrase

That backup can't be read; nobody can recover it. Take a new encrypted backup now, and keep the
passphrase in the club's password manager.

### Filling in Activity's past weeks (once, after 030 is deployed)

Activity's weekly figures start from the deploy. To fill in the weeks before it from past uploads,
preview first, then write. It works locally and writes about one row per scheme-week and one per
member, all or nothing within the day's write budget:

```sh
npm run admin -- activity backfill --env remote
npm run admin -- activity backfill --reason "Fill in Activity's past weeks" --env remote
```

For past uploads, a scheme's contacts are those the upload stored first, so re-sent contacts
aren't counted. It can be run again; it rebuilds the summaries from scratch.

### Members' contact downloads (035)

Members can download all their contacts as an ADIF file from their account page. The file holds
what the site stores, not their original log. Each start is in the audit log as
`entrant.contacts_download`. The Organiser page's **Contact downloads** section shows whether
downloads are on and today's use: downloads started and rows read, out of the 1,000,000 a day
downloads may use (ADR-0037).

If someone abuses it, choose **Switch off** there and give a reason. Members then see "Contact
downloads are switched off for now.", and any download in progress stops at its next page without
saving a file. **Switch on** brings it back. Both changes are in the audit log as
`settings.contact_downloads`.

Each member may start 3 downloads an hour. When the day's 1,000,000 rows are used, downloads
pause until 00:00 UTC, while uploads and scoring carry on.

### Music for Year on the Air (033)

The stories can play background music. The track belongs to the installation, not the code: keep
the file on your own computer and **never commit it**. The repository is public, and a track's
licence usually doesn't allow handing the file out. With no music set, stories play silently and
show no Music button.

**1. Choose a track.** Pick one whose licence lets you play it on a website, such as Pixabay's
Content Licence. Note its title, artist and licence: the Help page credits all three.

**2. Prepare the file.** It must be 2 MB or less, as MP3, Ogg, WAV or M4A. A 2-minute track at
96 kbps is about 1.5 MB. To re-encode it with [ffmpeg](https://ffmpeg.org), strip its tags and fade
out its last 6 seconds (here for a 127-second track; set `st` to the length less 6):

```sh
ffmpeg -i original.mp3 -map_metadata -1 -map 0:a -af "afade=t=out:st=121:d=6" -b:a 96k -ar 44100 track.mp3
```

The music loops until the visitor mutes it or leaves the story, so a track of 1 to 3 minutes suits
it.

**3. Preview.** Without `--reason`, the command only checks the file and says what it would write.
Nothing is changed:

```sh
npm run admin -- wrapped music set track.mp3 --title "<title>" --artist "<artist>" --licence "<licence>" --env remote
```

It prints the file's type and size and how many rows it would write: about one per 96 KB, plus two.

**4. Upload.** Run the same command again with a reason. This writes to the live site:

```sh
npm run admin -- wrapped music set track.mp3 --title "<title>" --artist "<artist>" --licence "<licence>" --reason "Year on the Air music" --env remote
```

If the day's write budget is nearly used, it stops before writing (exit code 4); run it again after
00:00 UTC.

**5. Check.** This command shows the stored details and ends with `Check: OK` when the stored bytes
match:

```sh
npm run admin -- wrapped music show --env remote
```

Then open a story, tap or press a key, and the music starts; the Music button turns it off.

**Changing or removing it.** Setting a new track replaces the old one and gives it a new address,
so visitors' browsers fetch the new one even though they keep a track for a year. To remove the
music:

```sh
npm run admin -- wrapped music clear --env remote                          # preview
npm run admin -- wrapped music clear --reason "<why>" --env remote          # remove it
```

Both setting and clearing are recorded in the audit log. Leave out `--env remote` to try any of
these on your local copy first.

## Updating the site

When a new version of Worked All is available (or you've changed the code yourself):

```text
git pull
npm ci
npm run deploy
```

Deploy asks nothing. In order, it:
1. finds the installation (from `.wa/installation.json`, written by setup);
2. records the database's **rollback point**, a point-in-time bookmark;
3. applies any new migrations (forward only);
4. builds the site and checks the bundle budget;
5. publishes it;
6. checks the site answers with the new version.

If anything fails after step 2, it prints the two commands that undo it: `wrangler rollback`
for the site's code, and a time-travel restore to the bookmark for the database (see
[Restoring](#restoring) below). `wrangler rollback` can't go back past the release that added
the scoring runner; see [Scoring runner](#scoring-runner) for what to do instead.
`npm run deploy -- --dry-run` checks an update builds without publishing anything or signing in.

If the club has set up automatic deploys, every change merged to `main` is deployed this way by
GitHub ([CI.md](CI.md)). To check the live site at any time, run `npm run doctor`. The installation
guide covers setup, custom domains and troubleshooting: [INSTALL.md](INSTALL.md).

## Scoring runner

The **scoring runner** re-scores results after a change: an organiser's adjustment, an amendment, a
country file, a members list, an upload that replaces a log. It is a Cloudflare Durable Object
inside the site's Worker (ADR-0041). A change wakes it, and it works in rounds about a second
apart until nothing is left, so a change shows within a minute and a large re-score within minutes.
Results, the queue and the daily counts stay in the database; the runner keeps only when it last
ran. Setup and deploy create it: there is nothing to install.

If the runner can't do the work, the 5-minute scheduled run scores as it did before the runner
came, a step at a time. Nothing queued is lost; it is only slower.

### What `doctor` says

`npm run doctor` has a **Scoring runner** line:

| State | Meaning | What to do |
|---|---|---|
| idle | Nothing is queued. | Nothing. |
| working | Work is queued and rounds are running. The line shows the last round, what is queued, and today's rounds and rows read. | Nothing. |
| paused | Today's limit is used: 2.5 million rows read by scoring, or 90,000 rows written. | Nothing: it resumes at 00:00 UTC. |
| out of rounds | The runner has used its 20,000 rounds for today. | Nothing: the scheduled run scores until 00:00 UTC. |
| switched off | Someone turned the runner off (the line says who, when and why). | `npm run scoring -- runner on --reason "…"` when it should run again. |
| stuck | Work has been queued for a while with no round since. | `npm run deploy`. If it stays stuck, turn the runner off and report it; the scheduled run scores meanwhile. |
| not deployed | The live site has no runner (an older deploy). | `npm run deploy`. |

If the Cloudflare token can't read the Worker's settings, the line works from the database alone and
says so.

### The switch

```text
npm run scoring -- runner off --reason "investigating slow rounds"
npm run scoring -- runner on --reason "fixed"
```

Off, nothing wakes the runner and the scheduled run scores alone, every 5 minutes. A round already
set to run checks the switch and stops. Each change is in the audit log with its reason. Add
`--env remote` for the live site, as for the other admin commands.

### Rolling back

Cloudflare doesn't let `wrangler rollback` go back past the deploy that added the runner (release A
of spec 039). Going back to a release after that one works as usual. If the runner itself is the
problem:

1. turn it off with the switch above, so the scheduled run scores alone; then
2. deploy a fix forward (`npm run deploy`).

A rollback to a release before the runner's wake-ups (release B) leaves the class in place and the
scheduled run scoring alone, so scoring continues.

### What to look for in the logs

The Worker's logs (`npx wrangler tail`, or the dashboard) carry one `scoring_runner` line a round,
with counts only, never a callsign:

```json
{"event":"scoring_runner","outcome":"job-step","steps":1,"mapped":15000,"queries":31,"rowsRead":30500,"cpuMs":95,"again":true,"invocations":12}
```

- `outcome` is the round's last step (`job-step`, `job-done`, `scanned`, `idle`), or `paused`, `off`,
  `daily-limit` or `error`. Repeated `error` lines mean the round is failing: the runner retries a
  minute later, and after 15 minutes the scheduled run takes over.
- `scoring_runner_wake_failed` and `scoring_runner_kick_failed` mean a request or the scheduled run
  couldn't reach the runner. Now and then is harmless. Many in a row, with work queued, is what
  `doctor` reports as stuck.
- The scheduled run's own `refdata_jobs` line has `runner`: `kicked` when the runner has the work,
  or `stuck`, `daily-limit`, `failed` or `absent` when the scheduled run scored itself.

## The club's look: logo, website and footer

Feature 021. Each command takes the usual `--env remote`, `--as <your name>` and a `--reason`, and is
recorded in the audit trail. The site picks up a change within a minute.

```sh
npm run entrants -- settings logo set path/to/logo.png --reason "Club logo" --env remote
npm run entrants -- settings logo show --env remote
npm run entrants -- settings logo clear --reason "New logo coming" --env remote
npm run entrants -- settings club-url https://www.example.org --reason "Club website" --env remote
npm run entrants -- settings invite organiser@example.org --reason "Invite other clubs" --env remote
npm run entrants -- settings source-url https://github.com/example/worked-all --reason "Source" --env remote
```

| Setting | What it does |
|---|---|
| **Logo** | Shown in the header on a light plate. It must be PNG, JPEG or WebP and at most 60,000 bytes; the type is judged from the file's content, and SVG is refused (it can carry scripts). Without a logo, or if it fails to load, the header shows the club's name. The same file works for War Machines. |
| **Club website** (`club-url`) | The logo and the footer's club name link to it. http or https only, at most 200 characters, no user name or password. |
| **Invitation** (`invite`) | Adds "Would your club like to run Worked All?" to the footer, with an email address or a web page. |
| **Source address** (`source-url`) | The footer's open-source credit and the build number link to it. Leave it unset if visitors can't open it. |

Clear any of them with `--clear` instead of a value (for the logo, `logo clear`).

## A notice on the home page

Feature 037. When a club contest runs on another site, a notice puts a card at the top of the
Contests list on the home page, labelled "On another site", with one link to it. There is one
notice at a time; setting it again replaces it. The site shows a change on the next page load.

```sh
npm run entrants -- settings notice set --title "Example Contest 2027" \
  --text "The club's 2027 contest runs on its own site." \
  --url https://contest.example.org --link-text "Go to Example Contest" \
  --until 2027-12-31 --reason "Point members to this year's contest" --env remote
npm run entrants -- settings notice show --env remote
npm run entrants -- settings notice clear --reason "Contest over" --env remote
```

| Value | Rule |
|---|---|
| `--title` | 1–80 characters |
| `--text` | 1–200 characters, plain text |
| `--url` | as `club-url`: http or https, at most 200 characters, no user name or password |
| `--link-text` | optional, 1–40 characters; without it the link reads "Go to" and the title |
| `--until` | optional, `YYYY-MM-DD`; the card disappears after that day ends (UTC) |

`show` says whether the notice is showing, has lapsed, or is stored but unusable. Setting and
clearing are recorded in the audit trail with the reason. A wrong value is refused with a message
naming it, and nothing is stored.

## Counting visits (Cloudflare Web Analytics)

Feature 041. Off unless you set a site token. When it's on, each page loads Cloudflare's analytics
script, and the privacy page (`/privacy`) says so by itself.

1. In the Cloudflare dashboard, open **Web Analytics** and choose **Add a site**. Enter the site's
   full host name (for example `contests.example.org`).
2. If Cloudflare offers automatic setup (the domain is proxied through Cloudflare), open **Manage
   site** and choose **Enable with JS Snippet installation**. Automatic setup would also add the
   script to the domain's other sites, and could count this one twice.
3. Copy the `token` value from the snippet: 32 letters and digits. It is public, not a secret.
4. Set it:

```sh
npm run entrants -- settings analytics <site token> --reason "Count visits" --env remote
npm run entrants -- settings analytics --clear --reason "Stop counting visits" --env remote
```

A change applies the next time someone loads the site. Figures appear under Web Analytics in the
dashboard. They include page addresses, and some of those contain callsigns (an entrant's page, for
example), so treat the dashboard as organiser-only.

## Test clock (tests only)

The organiser tools take "now" from `WA_TEST_NOW` (an ISO time) when it's set, so tests and the
season rehearsal can open and close a contest without waiting. It works against local databases
only. With `--env remote` the tools refuse it, so a real installation always runs on real time.

## Backups

- **Where they go:** `data/private/backups/`, which git ignores. The command refuses any folder
  inside the project that git would commit.
- **What's in them:** everything, including callsigns, contacts, sessions and key hashes. That is
  personal data: keep backups off shared folders, chat and email unless they're encrypted.
- **Encrypting:** `--encrypt` asks for a passphrase twice (12 characters or more) and never
  stores it. Use it for any backup that leaves your computer. A backup of the live site without
  it prints a warning.
- **When:** before the season, before an amendment or a big import, when uploads close, after
  results, and monthly. Status says when the last one is over 30 days old.
- **When not:** a backup blocks the live site while it's being taken, so choose a quiet time, not
  results night. It reads every row once, a small part of the Free plan's 5 million reads a day.
- **The manifest:** each backup has a `.manifest.json` beside it with its checksum, row counts
  and migrations. It holds no personal data.

## Restoring

There are two ways back. Which one to use depends on what went wrong.

### 1. From a backup file

Use this when you need data from a backup you took, or to move the site.

```text
npm run admin -- restore --file data/private/backups/<file> --dry-run --env remote
npm run admin -- restore --file data/private/backups/<file> --force-overwrite --env remote
```

- `--dry-run` checks the file and says what's in the target database. It changes nothing.
- The file's checksum is checked before anything changes. A damaged file or a wrong passphrase
  stops it.
- A backup made by a newer version of the site (with migrations this copy doesn't have) is
  refused: update first.
- A database that already holds data is replaced only with `--force-overwrite` and its name typed.
  A backup of what was there is taken first.
- Restoring writes every row again. A season is about 300,000 rows, more than the Free plan's
  100,000 writes a day, so the command warns you first. Restoring the whole live site from a file
  may need the second way.
- **If it fails part-way**, it prints the pre-restore backup's path and the exact command that
  puts the old data back. Run that command, or use the second way.

### 2. The platform's point-in-time recovery (Time Travel)

Cloudflare keeps the live database's history. On the Free plan you can go back to any minute in
the last 7 days (30 on Workers Paid). It restores inside Cloudflare rather than replaying rows
through your computer. Cloudflare says restoring costs nothing extra; its documentation doesn't
say whether a restore counts against the day's write allowance.

```text
npx wrangler d1 time-travel info <database name>
npx wrangler d1 time-travel restore <database name> --timestamp=2027-12-05T09:00:00Z
```

A restore overwrites the live database at once and cancels queries in progress. It prints a
bookmark: restoring to that bookmark undoes it. Restores are limited to 10 in 10 minutes.

Source: Cloudflare's documentation, checked on 2 December 2026:
- [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Limits](https://developers.cloudflare.com/d1/platform/limits/)
- [Pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [Import and export](https://developers.cloudflare.com/d1/best-practices/import-export-data/)

## Follow-ups for the owner

The dated launch steps, from now to the first day, are in [LAUNCH.md](LAUNCH.md).

- **War Machines** has its own copy of the backup and restore scripts. The shared kit
  (radio-kit) now has the same code, made product-neutral. Moving War Machines to the kit's
  version is its owner's decision; until then there are two copies.
- **radio-kit's tagged release is in use.** Worked All pins a release tag in `package.json`; a
  later release is adopted with `npm run kit:switch` ([CI.md](CI.md#adopting-a-kit-release)).
- **CI needs no radio-kit token** since radio-kit went public on 2026-12-10. The old
  `RADIO_KIT_TOKEN` secret can be deleted from Worked All's GitHub repository (LAUNCH.md step 6).
- **Other clubs** can install now that radio-kit is public (009 FR-016a,
  [INSTALL.md](INSTALL.md)).
- **SDARC's own site**: run `npm run setup` against SDARC's Cloudflare account, then add the
  Deploy secrets and variables ([CI.md](CI.md#secrets-and-variables)).
