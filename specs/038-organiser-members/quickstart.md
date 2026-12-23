# Quickstart: Organisers manage registered members (038)

How to prove the feature works. Contracts: [http.md](contracts/http.md), [ui.md](contracts/ui.md),
[cli.md](contracts/cli.md). Data: [data-model.md](data-model.md).

## Prerequisites

- `npm install`, then `npm run dev` (a local Worker with a local database and the web app). The
  dev start applies migration 0024.
- In the local site, register four accounts: M0AAA, M0BBB, G4ABC and G4XYZ. Give G4ABC an
  approved alias, an entry in an open contest and one upload. Give G4XYZ an entry in a final
  contest.
- `npm run admin -- organisers add M0AAA --reason "first organiser" --env local`, and the same
  for M0BBB.

## 1. The list (US1)

Sign in as M0AAA and open Organisers, then Accounts.

Expected:
- all four accounts, newest first, with status, registered and last seen; M0AAA and M0BBB marked
  Organiser;
- searching "G4A" shows G4ABC only, and searching G4ABC's alias shows it "(alias …)";
- the status links show the counts, and the address keeps `?q=&status=`.

Sign in as G4XYZ and open `/organiser/accounts`. Expected: "This page is for the club's organisers", the
organiser area's usual "not available" message.

## 2. One account (US2)

Open G4ABC. Expected: sign-in, aliases, the open-contest entry, the upload with its counts, and an
empty history. Compare with `npm run admin -- entrants show G4ABC --env local`; it shows the same
entries, aliases and sessions.

## 3. Suspend and restore (US3)

On G4ABC, choose Suspend, give the reason "logs under review" and confirm.

Expected:
- G4ABC, signed in elsewhere, is signed out on their next request and can't sign in;
- the history shows "Suspended by M0AAA";
- the organiser page's Notices list says so;
- `entrants show G4ABC` says suspended.

Choose Restore with a reason. Expected: G4ABC can sign in with their key again.

## 4. Safeguards (US5)

- Open M0AAA's own page. Expected: no buttons, and a link to your account page.
- Open M0BBB's page. Expected: no buttons, and "Remove the organiser role first".
- With the browser's developer tools, send `POST /api/v1/organiser/accounts/M0BBB/delete` with a
  matching `confirm` and a reason. Expected: `409`, `target_organiser`, and M0BBB unchanged.
- Remove M0BBB's organiser role on the organiser page, then open M0BBB again. Expected: Suspend
  and Delete account are offered.

## 5. Delete (US4)

On G4ABC choose Delete account.

Expected:
- the dialog names the open contest as rescored, and says the callsign stays reserved;
- typing anything but G4ABC and confirming says "Type G4ABC to confirm." and deletes nothing;
- after confirming, the page shows G4ABC as deleted with "Issue a recovery code to restore it";
- registering G4ABC again is refused;
- the open contest's standings no longer include G4ABC once the scoring queue has run.

On G4XYZ, delete as well. Expected: the dialog lists the final contest under "Final results stay
as published", and that contest's results page is unchanged afterwards.

## 6. The command line (FR-010, FR-017)

```sh
npm run admin -- entrants suspend M0BBB --reason "cli check" --env local
npm run admin -- entrants restore M0BBB --reason "cli check" --env local
```

Expected: the same output and exit codes as before 038, and two new notices on the organiser page
reading "… from the command line".

## 7. Automated checks

```sh
npm test            # Workers tests: services, guard, parity, list, view, migration 0024; CLI; web pages
npm run typecheck
npm run lint
npm run build       # bundle check: the main chunk grows by at most 1 KB
npm run test:e2e    # accounts spec, axe at 320 px in light and dark
```

Expected: everything passes, the existing entrants CLI tests pass unchanged, and the parity test
finds identical rows after deleting in the site and on the command line (SC-003).

## 8. Live (after deploy, with the owner's approval)

Applying 0024 on the live database comes with the deploy, as every migration does. Take a backup
first (`npm run admin -- backup`). Afterwards, sign in as an organiser and open Accounts. Make no
changes to real accounts as part of the check.
