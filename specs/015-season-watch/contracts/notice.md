# Contract: The notice and summary issues

## Notice

```markdown
<!-- worked-all-watch:notice -->
<!-- codes: backup-stale,uploads-paused -->
## Things that need you

- **Uploads are paused** until midnight UTC: 100,000 rows written today.
  Nothing to do; they reopen by themselves.
- **The last backup is older than 30 days.**
  `npm run admin -- backup --env remote --encrypt`

Checked 14 March 2027 at 06:02 UTC. When everything here is dealt with, the next daily check closes this notice. What each line means: docs/OPERATIONS.md, "The season watch".
```

- **Title:** `Season watch: 2 things need you`.
- **Comment on a new code:** `New: <action>`, with each new action's text and command, then
  `The notice above lists everything still open.`
- **Close comment:** `Resolved: nothing needs you as of <UTC time>.` The issue is then closed with
  `state_reason: completed`.
- **Can't read the site:** the code is `site-unreadable`. The text is `The watch couldn't read the
  site: <scrubbed error>`, and the command is `npm run doctor`.

- **Withheld:** the code is `watch-withheld`. The fixed text is "The watch withheld text that
  looked like personal data. Run `npm run watch -- --print` on your computer to see it." (research
  R13).

## Summary

The issue is titled `Season summary 2027`, and its body is the marker plus one line explaining
what it is. Each week gets a comment:

```markdown
### Week to Monday 2027-03-15

| Contest | Entrants | Uploads (week) | Contacts (week) | Contacts (total) | Uploads close |
|---|---|---|---|---|---|
| Worked All Europe 2027 (wae-2027) | 41 | 12 | 3,410 | 58,220 | in 265 days |

Site: country file VER20270310 (4 days old) · last backup 12 days ago · busiest day 31 % of the write allowance
```

- With no active contest: `No contest is open or recently closed.` followed by the health line.
- A busiest day at 80 % or more ends with ` ⚠ close to the daily limit (docs/OPERATIONS.md#…)`.

Times are written as words ("14 March 2027 at 06:02 UTC"), never ISO: `…00Z` would look like a
callsign to the scan. The site's version isn't shown: the watch reads the database, not the site.

## Personal data

None, in any text: no callsign, name, email, access key, log content, URL of a members list, or
file path under `data/private`. The scan (watch-cli step 4) is tested against these:
- a notice built from every action code;
- a job reason containing a callsign and a URL, which arrives scrubbed;
- a summary.

The tests must show the scan catches a planted callsign and a planted email.
