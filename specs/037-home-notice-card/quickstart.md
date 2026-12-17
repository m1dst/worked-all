# Quickstart: Home notice card (037)

How to prove the feature works. Contracts: [commands.md](contracts/commands.md),
[api.md](contracts/api.md), [ui.md](contracts/ui.md). Data: [data-model.md](data-model.md).

## Prerequisites

- `npm install`, then `npm run dev` (a local Worker with a local database and the web app).

## 1. Set a notice locally (US2, FR-003)

```sh
npm run entrants -- settings notice set --title "War Machines 2027" \
  --text "The club's 2027 contest runs on its own site." \
  --url https://warmachines.sdarc.net --link-text "Go to War Machines" \
  --until 2027-12-31 --reason "Point members to War Machines" --env local
```

Expected: the reply shows the notice as in commands.md, and the exit code is 0.

## 2. See it on the home page (US1, FR-005–FR-008)

Open the home page and reload it.

Expected:
- The first card in Contests is "War Machines 2027", labelled "On another site", with no Enter
  button.
- "Go to War Machines" opens https://warmachines.sdarc.net.
- With no local contests, the line below reads "There are no Worked All contests to enter at the
  moment."
- `curl -s localhost:8787/api/v1/config` includes `"notice"` without `until`.

## 3. Refusals (US2 scenario 4)

- `--url ftp://example.org` → exit 1, address message, nothing stored.
- `--until 2027-02-30` → exit 1, date message.
- `--title` of 81 characters → exit 1, length message.
- No `--text` → exit 2, usage line.

## 4. Lapse and clear (US2 scenarios 2, 3 and 5)

- Set again with `--until 2026-01-01`. Expected: a warning in the reply; the home page shows no
  notice; `settings notice show` says "Lapsed on 2026-01-01".
- `settings notice clear --reason "Done" --env local`. Expected: `show` says "No notice set".
- The audit log holds `settings.notice` and `settings.notice-clear` with their reasons.

## 5. Automated checks

```sh
npm test            # unit and Workers tests, including the new notice tests
npm run typecheck
npm run lint
npm run build       # bundle checks (main chunk budget, engine guard)
npm run test:e2e    # home notice spec and axe at 320 px, light and dark
```

Expected: everything passes, and the existing home page tests pass unchanged (SC-003).

## 6. Live (after deploy, owner's approval)

Run step 1 with `--env remote`, then open the live home page.
