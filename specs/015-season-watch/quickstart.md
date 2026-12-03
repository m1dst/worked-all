# Quickstart: Season Watch

Run from `L:\Projects\Radio\SDARC\WorkedAll`. Nothing here touches a real account or repository.

## 1. The health record and the new actions

```text
npx vitest run --project worker apps/worker/test/refdata/watch-health.test.ts scripts/admin/status.test.ts
```

**Expected:**
- the heartbeat is written at most once in 15 minutes;
- `jobs-stopped` appears after 1 hour without a heartbeat;
- `job-failing:members-sync` appears after 3 failed runs, and goes after one success;
- the existing action texts are unchanged.

## 2. The notice, against the fake account and a fake tracker

```text
npx vitest run --project admin-node scripts/watch/
```

**Expected:**
- nothing wrong: no issue;
- a waiting country file: one issue opened;
- the same next day: no new comment;
- a paused upload added: one comment;
- the country file confirmed, and uploads reopened: a "Resolved" comment, and the issue closed;
- an unreadable site: notice `site-unreadable`, exit 1;
- the personal-data scan catches a planted callsign and email.

## 3. By hand, print only

```text
npm run dev -- --setup-only
npm run watch -- --local --print
npm run watch -- --local --print --summary
```

**Expected:** the notice and summary Markdown are printed. No GitHub token is needed and nothing is
sent.

## 4. The workflow rules

```text
npm run check:workflows
```

**Expected:** ✓ for `ci.yml`, `deploy.yml` and `watch.yml`. Add `issues: write` to `ci.yml` and
the check fails, then remove it again.

## 5. The rehearsal

```text
npm run rehearse
```

**Expected:** the season rehearsal also runs `watch --local --print` at:
- the opening, with nothing to do;
- a staged country file, which gives `country-staged:…`;
- uploads closed, with nothing to do.

## 6. The gate

```text
npm run typecheck && npm run lint && npm test && npm run build && npm run check:migrations && npm run check:rollback-note
```

## The owner, at launch (LAUNCH.md)

Only with the owner's approval:
1. push `watch.yml` with the rest;
2. run "Season watch" by hand in `print` mode, then in `check` mode;
3. confirm that the run shows as active after the first scheduled run (research R7).

Set `WA_WATCH=off` to switch the watch off.
