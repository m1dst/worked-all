# Command-line contract: `entrants` (changes only)

`npm run admin -- entrants suspend|restore|delete` keep their arguments, output, JSON output and
exit codes (FR-017). Two things change, both behind the existing output:

1. They call the shared services in `apps/worker/src/entrants/moderation.ts` with `guard: false`,
   instead of inline SQL (research R2). The command line can still suspend or delete an
   organiser's account, as it can still remove the last organiser.
2. Each success also writes an organiser notice (`entrant.suspend`, `entrant.restore` or
   `entrant.delete`), shown on the organiser page. The command line sends no email, as
   `organisers add` and `organisers remove` don't.

`recovery issue` on a deleted account also writes an `entrant.restore` notice.

The help text (`scripts/admin/help.ts`) is unchanged. `docs/OPERATIONS.md` names the site's
Accounts page as the alternative to these commands.
