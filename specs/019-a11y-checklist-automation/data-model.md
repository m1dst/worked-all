# Data model: Automate the AC8 manual checklist

No stored data changes. Test-time entities:

| Entity | Fields | Source |
|---|---|---|
| View | `route`, `name`, `needs`, `path(setup)` | existing `tests/acceptance/views.ts` (28 entries) |
| Setup | contest, final, board, callsign, certificate, participation, bingo, archive | 014's sweep setup, moved to `tests/acceptance/sweep-setup.ts` |
| Form | `view` (route), `submit` (role and name), `provoke(page)` (fills synthetic bad input) | new `tests/acceptance/forms.ts` (6 entries: register, sign in, recover, upload, add a contact, enter a contest) |
| CheckResult | `examined: number`, `failures: string[]` | each check in `tests/e2e/a11y-checklist.ts` |
| Finding | view, element, rule, fix, commit | `specs/019-a11y-checklist-automation/findings.md` |
| Manual pass record | `criterion`, `date`, `by`, `tools`, `result`, `notes` | existing `docs/acceptance/records.json` (`manual`), written by the owner |

Validation: a CheckResult with `examined: 0` on a view where the check should find something (a
form view for `names`, a leaderboard for `tables`) is itself a failure, so a broken selector can't
pass silently (spec edge case).
