# Launching SDARC's Worked All for WAE 2027

The owner's runbook from 3 December 2026 to the first day. **Worked All Europe 2027 opens at
00:00 UTC on 1 January 2027.** Its uploads close on 5 December 2027 (D1).

Each step says:
- who does it;
- the exact command;
- when it's done;
- how to undo it.

Steps marked **owner approval** touch a real account or a public place: SDARC's Cloudflare
account, GitHub or the live site. Nobody runs them for the owner, and nothing in development
does them (013 FR-010). The other steps are local.

The commands are the ones the tools have today. `scripts/ops/launch-runbook.node.test.ts` checks
that they exist, that the dates run in order, and that every outward step is marked.

## Before anything outward

### 1. Rehearse the season
- **When:** by 2026-12-05
- **Who:** maintainer
- **Approval:** none
- **Command:** `npm run rehearse`
- **Done when:** all fourteen steps pass in `test-results/rehearsal/report.md`.
- **Undo:** nothing to undo (a local, synthetic installation).

### 2. Check radio-kit is ready to release
- **When:** by 2026-12-05
- **Who:** maintainer
- **Approval:** none
- **Command:** `npm --prefix ../radio-kit run release:check`
- **Done when:** every line is ✓ (version 0.1.0, its changelog heading, a clean tree, no tag yet,
  lint, the format check, typecheck and tests). It ends with the owner's steps below.
- **Undo:** nothing to undo (it only reads).

## The repositories

### 3. Create Worked All's GitHub repository
- **When:** by 2026-12-08
- **Who:** owner
- **Approval:** owner approval (creates a repository on GitHub)
- **Command:** `gh repo create m1dst/worked-all --private --source . --push`, or create it
  empty in GitHub's web page, then `git remote add origin https://github.com/m1dst/worked-all.git`
  and `git push -u origin main`.
- **Done when:** the repository exists, private, with the main branch. Its first CI run fails at
  the radio-kit step until steps 4–6 are done. That is expected.
- **Undo:** `gh repo delete m1dst/worked-all` (only while nobody else uses it).

### 4. Push radio-kit
- **When:** by 2026-12-08
- **Who:** owner
- **Approval:** owner approval (publishes the kit's local commits to GitHub, privately)
- **Command:** `git -C ../radio-kit push origin main`
- **Done when:** `git -C ../radio-kit status` says "up to date with 'origin/main'".
- **Undo:** a revert commit pushed the same way. Rewriting pushed history is not recommended.

### 5. Tag radio-kit 0.1.0
- **When:** by 2026-12-08
- **Who:** owner
- **Approval:** owner approval (a release tag on GitHub)
- **Command:** 0.1.0 holds the work of 016–020 too (owner decision, 2026-12-04; its changelog
  section is dated 2026-12-04). `git -C ../radio-kit tag -a v0.1.0 -m "radio-kit 0.1.0"` and
  `git -C ../radio-kit push origin v0.1.0`
- **Done when:** `git ls-remote --tags https://github.com/m1dst/radio-kit.git v0.1.0` shows it.
- **Undo:** before anyone has adopted it: `git -C ../radio-kit push origin :refs/tags/v0.1.0`, then
  `git -C ../radio-kit tag -d v0.1.0`. Once adopted, release a 0.1.1 instead.

### 6. Give CI read access to radio-kit
- **When:** by 2026-12-08
- **Who:** owner
- **Approval:** owner approval (removes a secret on GitHub)
- **Command:** none to give: radio-kit went public on 2026-12-10 (step 21, done early), so CI
  reads it with no token. The `RADIO_KIT_TOKEN` secret this step used to set is no longer read:
  remove it with `gh secret delete RADIO_KIT_TOKEN` and revoke the token in GitHub's settings.
- **Done when:** `gh secret list` no longer names `RADIO_KIT_TOKEN`.
- **Undo:** nothing to undo; no workflow reads the secret.

### 7. Switch Worked All to the tagged kit
- **When:** by 2026-12-10
- **Who:** maintainer
- **Approval:** owner approval (the result is pushed to GitHub)
- **Command:** `npm run kit:switch -- --tag v0.1.0`, then `npm test`. Remove the kit checkout
  steps from the workflows ([CI.md](CI.md#radio-kit)), make CI's kit-pin step strict
  (`npm run check:kit-pin -- --strict`), commit `package.json`,
  `package-lock.json`, `.npmrc` and the workflows, and push.
- **Done when:** `package.json` names `github:m1dst/radio-kit#v0.1.0`, `npm test` passes, and
  `npm run check:kit-link` and `npm run check:kit-pin -- --strict` say ✓.
- **Undo:** before pushing, `git checkout -- package.json package-lock.json .npmrc` and
  `npm ci`. After pushing, a revert commit (check:kit-link will name it; the owner approves it
  in review).

### 8. CI is green
- **When:** by 2026-12-10
- **Who:** owner
- **Approval:** none
- **Command:** `gh run list --limit 3`
- **Done when:** the latest CI run on main passes both jobs (validate, and e2e with the season
  rehearsal).
- **Undo:** nothing to undo. Fix what fails, and push again.

## SDARC's installation

### 9. Install the site on SDARC's Cloudflare account
- **When:** by 2026-12-15
- **Who:** owner
- **Approval:** owner approval (creates the Worker and database on SDARC's Cloudflare account)
- **Command:** `npm run setup` (it asks each question). For the custom domain, answer
  `workedall.sdarc.net` if its DNS is on this Cloudflare account; otherwise answer `none` and use
  the workers.dev address (D8; a domain can be added later with
  `npm run setup -- --custom-domain workedall.sdarc.net`).
- **Done when:** setup ends with the site's address and "✓" for every step, and
  `npm run doctor` finds no problems.
- **Undo:** see [INSTALL.md](INSTALL.md#undoing-an-update). A new installation with no entrants
  can be removed in the Cloudflare dashboard (the Worker and the database), then
  `.wa/installation.json` deleted.

### 10. Add the Deploy secrets and variables
- **When:** by 2026-12-15
- **Who:** owner
- **Approval:** owner approval (sets secrets and variables on GitHub)
- **Command:** `gh secret set CLOUDFLARE_API_TOKEN` (the token from
  [CI.md](CI.md#the-cloudflare-api-token), pasted when asked),
  `gh variable set CLOUDFLARE_ACCOUNT_ID --body <account id>`,
  `gh variable set WA_INSTALLATION_ID --body <installation id from setup>`, and, with a custom
  domain, `gh variable set WA_CUSTOM_DOMAIN --body workedall.sdarc.net`
- **Done when:** `gh secret list` and `gh variable list` name them, and the next push to main
  deploys through the Deploy workflow.
- **Undo:** `gh secret delete CLOUDFLARE_API_TOKEN`, `gh variable delete <name>`, and roll the
  token in the Cloudflare dashboard.

### 11. Deploy and record the recovery bookmark
- **When:** by 2026-12-15
- **Who:** owner
- **Approval:** owner approval (deploys to the live site)
- **Command:** `npm run deploy`
- **Done when:** it ends with "Deployed" and prints the rollback lines, including a database
  bookmark. The launch check's "Recovery bookmark" line is ✓.
- **Undo:** the rollback lines it prints (`npx wrangler rollback …` for the code, the bookmark
  restore for the database).

### 12. Switch on the season watch
- **When:** by 2026-12-15
- **Who:** owner
- **Approval:** owner approval (runs a workflow that reads the live database and opens issues in the repository)
- **Command:** `gh workflow run watch.yml -f mode=print`, then `gh workflow run watch.yml -f mode=check`
- **Done when:** both runs succeed (`gh run list --workflow watch.yml`). The check run opens a
  "Season watch" issue if something needs you; on a new site that is "no country file yet" and
  "no backup yet", which steps 13 and 17 resolve (the next daily check then closes it).
  After the first scheduled run (06:00 UTC), `gh workflow list` shows "Season watch" as active
  (docs/OPERATIONS.md, "The season watch").
- **Undo:** `gh variable set WA_WATCH --body off` switches it off; close any notice it opened.

## The season's data

### 13. Import the real country file
- **When:** by 2026-12-18
- **Who:** organiser
- **Approval:** owner approval (writes to the live database)
- **Command:** `npm run refdata -- country check --env remote` (fetches AD1C's current file from
  country-files.com now, and applies it if it passes the checks; the site also checks every 6
  hours), or `npm run refdata -- country import <cty.dat> --env remote`
- **Done when:** `npm run admin -- status --env remote` shows the country file, 0 days old.
- **Undo:** import the previous file again. Every version is kept (`country versions`).

### 14. Load the members and invited lists
- **When:** by 2026-12-18
- **Who:** organiser
- **Approval:** owner approval (writes to the live database)
- **Command:** `npm run refdata -- members sync --file <members.csv> --env remote`, then for each
  invited club `npm run refdata -- list import invited --group swindon <file> --reason "Swindon's list" --env remote`
  (and `--group andover`)
- **Done when:** `npm run refdata -- list show invited --env remote` lists both clubs, and the
  members count matches the membership secretary's.
- **Undo:** sync again from a corrected file. A large removal is held for
  `npm run admin -- members confirm` (OPERATIONS.md).

### 15. Set the club's name and registration
- **When:** by 2026-12-18
- **Who:** organiser
- **Approval:** owner approval (writes to the live database)
- **Command:** `npm run entrants -- settings club-name "<the club's name>" --reason "Launch" --env remote`
  and `npm run entrants -- registration mode lists --reason "Members and invited clubs (D2)" --env remote`
- **Done when:** the site's header shows the club's name, and registering a callsign that's on
  no list is refused.
- **Undo:** run the same commands with the previous values.

### 16. Register and publish WAE 2027
- **When:** by 2026-12-20
- **Who:** organiser
- **Approval:** owner approval (publishes the rules on the live site)
- **Command:** `npm run admin -- contest check contests/presets/wae-2027.json`, then
  `npm run admin -- contest draft contests/presets/wae-2027.json --reason "WAE 2027" --env remote`
  and `npm run admin -- contest publish wae-2027 --reason "Rules agreed" --env remote`
- **Done when:** the rules page is on the site, and the contest is "published, opens
  1 January 2027 00:00 UTC".
- **Undo:** before publishing, register a corrected draft. After publishing, the rules are fixed:
  changes are audited amendments (`npm run admin -- contest amend`).

## The last week

### 17. Take a fresh backup
- **When:** by 2026-12-27
- **Who:** organiser
- **Approval:** owner approval (reads the live database)
- **Command:** `npm run admin -- backup --env remote --encrypt`
- **Done when:** a new `.wabak` file is in `data/private/backups/`, and the passphrase is stored
  apart from it.
- **Undo:** nothing to undo (a backup only reads). Keep it private: it holds personal data.

### 18. Run the launch check
- **When:** by 2026-12-27
- **Who:** owner
- **Approval:** owner approval (reads SDARC's Cloudflare account and the live site)
- **Command:** `npm run launch-check`
- **Done when:** "Ready to launch." All blocking lines are ✓. A "?" for GitHub means `gh`
  couldn't read the names: check them by hand in the repository's settings.
- **Undo:** nothing to undo (it only reads). Fix each ✗ with the command it names, then run it
  again.

### 19. Announce
- **When:** by 2026-12-31
- **Who:** owner
- **Approval:** owner approval (a public announcement)
- **Command:** — (the club's usual channels: the newsletter, the club net, the website)
- **Done when:** members and the invited clubs know the address, that registration opens now,
  and that WAE 2027 starts on 1 January.
- **Undo:** a correction in the same channels.

## After launch (not blocking)

### 20. War Machines and the shared kit
- **When:** after launch
- **Who:** owner
- **Approval:** none
- **Command:** — (War Machines' own decision: move its backup and restore scripts to radio-kit's
  versions, which are the same code made product-neutral)
- **Done when:** War Machines depends on a tagged radio-kit, or its owner decides to keep its own
  copy.
- **Undo:** War Machines keeps its copy; nothing in Worked All changes.

### 21. Open radio-kit for other clubs
- **When:** after launch
- **Who:** owner
- **Approval:** owner approval (makes the kit public)
- **Command:** `gh repo edit m1dst/radio-kit --visibility public --accept-visibility-change-consequences`
- **Done when:** the kit is public (or published as a package), and INSTALL.md no longer needs a
  token for it (009 FR-016a). Done on 2026-12-10, ahead of launch.
- **Undo:** `gh repo edit m1dst/radio-kit --visibility private --accept-visibility-change-consequences`
  (forks made while it was public remain). CI would then need a kit token step again (git
  history has it) and the `RADIO_KIT_TOKEN` secret from step 6.
