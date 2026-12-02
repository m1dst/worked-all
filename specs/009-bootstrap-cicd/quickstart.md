# Quickstart: validating Bootstrap and CI/CD (009)

Nothing here touches a real Cloudflare account or GitHub repository (FR-020). Setup and deploy
are exercised:
- against a fake Wrangler runner (recorded responses) and local databases;
- with `--dry-run`.

The owner's real install is a separate, approved step.

## Automated gates

| Command | Proves |
|---|---|
| radio-kit `npm test` | account and database lookup (create only if missing), secrets through stdin or a temporary file that is removed, config rendering (unsafe values and leftovers refused), version, smoke waits, migration, portability and rollback-note checks |
| `npm test` | setup's steps and idempotency over a fake account and a local database (SC-002); deploy's order, bookmark-first, failure output (SC-003); doctor's checks and exit codes; health and version endpoints; workflow rules (SC-004); no secret values in outputs (SC-005) |
| `npm run check:portability`, `check:migrations`, `check:workflows` | the repository passes its own checks |
| `npm run deploy -- --dry-run` | a production bundle and configuration build and validate with no account |

## Scenarios

1. **Fresh install (US1)**, fake account:
   ```text
   setup --yes --installation-id test-club --club-name "Test ARC" --first-contest yes
   ```
   - Twelve steps are shown; the manifest is written; the config is rendered and git-ignored.
   - The fake account records: database created, migrations applied, salt uploaded once,
     deploy, smoke.
   - Run it again: "kept" on every step; the database contents and secret names are unchanged.
2. **Deploy (US2):** with the manifest, `deploy` takes no questions.
   - The bookmark is recorded before migrations.
   - A failing smoke check prints the rollback lines.
   - `deploy --ci` without `WA_INSTALLATION_ID` exits 2 naming it.
   - `deploy --dry-run` with no sign-in succeeds.
3. **Doctor (US4):**
   - `doctor --local` on this machine: all `✓`;
   - with the fake account missing `IP_HASH_SALT`: one `✗` with the fix, exit 1.
4. **Checks (US3, US5):** seed each violation in a temporary repository and see the matching check
   fail:
   - a real-looking account id;
   - an edited migration;
   - an unpinned action;
   - a missing rollback note;
   - a kit link switched back from a tag.
5. **Guide (US6):** every `npm run …` in `docs/INSTALL.md` and `docs/CI.md` parses to a real script
   and options.

Record the evidence in `checklists/requirements.md`.
