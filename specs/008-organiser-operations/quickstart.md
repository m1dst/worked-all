# Quickstart: validating Organiser Operations (008)

## Prerequisites

- A local site with migrations applied, the synthetic country file and test lists (as 005–007).
- A few entrants with uploaded synthetic logs in WAE 2027 (the e2e helpers or 005's quickstart).
- No real data: backups of the local test database only.

## Automated gates

| Command | Proves |
|---|---|
| `npm test` | admin delegation equals the original commands (FR-001); status facts; contest new and check; a stored preview of current rules equals the live boards (SC-003) and writes nothing; amendments recorded, refused when they contradict the status, and agreeing with a rebuild (SC-004); restore guards (SC-006); no files written into version control (SC-008) |
| radio-kit `npm test` | encryption round trip, tamper and wrong passphrase, foreign-key drop order, manifest, a local export and restore round trip |
| `npm run test:e2e` | the rules page shows an amendment; a restored local database serves the same leaderboard (SC-005) |

## Scenarios

1. **Front door (US1).**
   - `npm run admin` lists the groups; `npm run admin -- help results` lists its commands.
   - `npm run admin -- entrants show G4OED` equals `npm run entrants -- entrants show G4OED`.
   - `npm run admin -- status` shows the contests, re-scoring, today's allowance, the country file,
     members sync, requests and "Action: no backup yet".
2. **Next year (US2).**
   - `admin contest new --from wae-2027 --id wae-2028`, then `admin contest check
     data/private/contests/wae-2028.json` and `admin contest rules
     data/private/contests/wae-2028.json`. `git status` shows nothing new.
   - `admin contest draft …`, then `admin contest publish wae-2028 --reason test`.
   - Time it (SC-002).
3. **Preview (US3).**
   - `admin contest preview wae-2027 --stored` equals the WAE 2027 leaderboard.
   - `admin contest preview data/private/contests/wae-2028.json --logs <synthetic logs>` shows boards, awards and
     reasons.
4. **Amendment (US4).**
   - Withdraw one entrant first, so the re-scoring covers a withdrawn entry.
   - Edit a copy of WAE 2027 (add 4m to the bands); `admin contest amend wae-2027 <file> --reason
     test --now`.
   - Check the diff, the projection, the rules page's amendment line and the changelog.
   - `npm run scoring -- rebuild wae-2027` reports identical.
5. **Backup and restore (US5).**
   - `admin backup` and `admin backup --encrypt`: files and manifests appear in
     `data/private/backups/`, and `git status` shows nothing.
   - `admin restore --file … --persist-to <fresh dir>`: counts match.
   - Restoring onto the populated database is refused; with `--force-overwrite --confirm <name>` a
     pre-restore backup appears first.
   - A wrong passphrase changes nothing.
   - A backup whose manifest names a migration this site lacks is refused before any change.
6. **Runbook (US6).** Follow `docs/OPERATIONS.md`'s season calendar on the local database.

Record the evidence in `checklists/requirements.md`.
