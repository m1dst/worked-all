# Research: Organisers manage registered members

Decisions for the 038 plan. Each records what was chosen, why, and what else was considered.

## R1 - The page is called Accounts, at `/organiser/accounts`

**Decision**: the site calls the new pages **Accounts** (`/organiser/accounts`,
`/organiser/accounts/:callsign`). The API uses the same paths. The spec's "Members page" is this page.

**Rationale**: "members" is already used twice in the organiser area:

- `/organiser/members/held` and `/organiser/members/:runId/confirm|reject` are the club
  membership sync (024). A `/organiser/members/:callsign` route would share that prefix, and a
  callsign route next to `held` is easy to get wrong.
- The Activity dashboard (030) has a page titled Members at `/organiser/activity/members`.

"Accounts" also matches what the page manages: registered sign-ins, not club membership.

**Alternatives considered**: `/organiser/entrants`, which is the command line's word but reads
oddly on a page that lists people who never entered; and "Registered members", which is still
easy to confuse with the club membership list.

## R2 - One service for the site and the command line

**Decision**: a new module, `apps/worker/src/entrants/moderation.ts`, with `suspendAccount`,
`restoreAccount` and `deleteAccountAsOrganiser`. The site's routes and `scripts/entrants/commands.ts`
(`entrants suspend|restore|delete`) both call it. Each service does the following in one batch:

1. checks the account's current state;
2. writes the change;
3. writes the audit row;
4. writes the organiser notice.

The site passes `guard: true`, which refuses the actor's own account and any organiser's account
(FR-011, FR-012). The command line passes `guard: false`, so it keeps today's behaviour (FR-017),
as 024's `--force` keeps the command line able to do what the site can't.

`deletion.ts` gains `deleteAccountStmts(db, input)`, which returns the statements that
`deleteAccount` runs today. `deleteAccount` keeps its signature and the self-delete route keeps
using it. The organiser path combines those statements with its guard and notice in one batch
(R3). What deletion removes is unchanged (FR-007), and SC-003 is tested by running both paths on
identical accounts.

**Rationale**: constitution VI (one copy). Today the command line's suspend and restore are inline
SQL in `scripts/entrants/commands.ts`; the site needs the same effect, so the SQL moves into the
worker, beside `deletion.ts` and `recovery.ts`, which the command line already imports.

**Alternatives considered**: a second copy of the SQL in the route, rejected because the two
copies would drift; and having the site call the command line, which isn't possible from a
request.

## R3 - The organiser guard is part of the write, not only a check before it

**Decision**: every suspend, restore and delete batch starts with a precondition statement. It
fails, and so rolls back the whole batch, if the account isn't in the expected state at that
moment. On the site, that also covers the account being an organiser:

```sql
SELECT CASE
  WHEN ?2 = 1 AND EXISTS (SELECT 1 FROM organisers WHERE player_id = ?1) THEN json('refused')
  WHEN (SELECT status FROM players WHERE id = ?1) NOT IN (SELECT value FROM json_each(?3)) THEN json('refused')
END
```

- `?2` is 1 on the site and 0 on the command line, which keeps no organiser guard (FR-017).
- `?3` lists the statuses the action starts from: `["active"]` to suspend, `["suspended"]` to
  restore, `["active","suspended"]` to delete.

`json('refused')` raises "malformed JSON" only when the `CASE` picks it. D1 runs a batch as one
transaction, so nothing is written. The service then re-reads the account and refuses with the
cause: `target_organiser`, `already_deleted`, `not_active` or `not_suspended` (FR-015). Before
the batch, the service also checks the same conditions in an ordinary query, so the usual case
gets a clear message without depending on the error.

The other statements in the batch carry no conditions of their own. Some can't, such as
radio-kit's ready-made statement that ends every session. The precondition makes the whole batch
all-or-nothing, so two organisers acting at once produce one change, one audit row and one notice.

**Rationale**: a check followed by a separate write leaves a gap. In that gap one organiser could
promote the target while another deletes it. Or two organisers could remove each other's role and
account at once, leaving no organiser, which SC-005 forbids. Putting the guard inside the
transaction closes the gap without a lock or a Durable Object (constitution I).

**Check before relying on it** (first task in the implementation): in the Workers test pool,
confirm that the precondition statement aborts a D1 batch and leaves every row unchanged, and
record the error text the service matches. If D1 behaves differently, fall back to a guard row
instead. That would be an `INSERT` into a one-column table with a `CHECK` that fails when the
precondition doesn't hold, written in migration 0024. The failure mode is the same.

**Measured 2026-12-23 (T002, `apps/worker/test/organisers/guard-batch.test.ts`)**: on the Workers
pool's D1, the batch rejects with "malformed JSON" and none of its statements is applied, both for
the organiser condition and for the status condition. The fallback isn't needed.

**Alternatives considered**: check-then-write only (leaves the gap); a trigger on `players`, which
would also block the command line and the self-delete, against FR-017.

## R4 - Notices and email

**Decision**: migration `0024_account_actions.sql` rebuilds `organiser_notices` to admit three
more kinds: `entrant.suspend`, `entrant.restore` and `entrant.delete`. It follows 0021's
rebuild-and-copy pattern, keeping ids. Notice text follows the style of 024's grant notices:

- "G4ABC's account was suspended by M0XYZ: logs under review."
- "G4ABC's account was restored from the command line: …"
- "G4ABC's account was deleted by M0XYZ: …"

The reason is cut so the text fits the table's 300-character limit. After the batch, the site's
routes call `notifyOrganisers`, with the subject "Worked All: an account changed". The command
line writes the notice and sends no email, as `organisers add` does today.

Restoring a deleted account through a recovery code (`issueRecovery`) already audits
`entrant.restore`. It gains the same notice, through the same helper, so a deleted account coming
back is seen too.

**Rationale**: the spec's assumption that suspend, restore and delete all notify; and the 024
pattern of a notice in the site plus email where an address exists. The command line has no email
binding (024 research), so a notice is what it can give.

**Alternatives considered**: reusing an existing kind, such as `organiser.remove`, which would
make the notices list mislabel what happened; or a free-text kind with no `CHECK`, which loosens a
constraint that the other kinds rely on.

## R5 - The list: paged in SQL, searchable by callsign and alias

**Decision**: `GET /organiser/accounts?q=&status=&page=` returns 50 accounts a page, newest
registration first, with counts for each status that respect the search. It makes two queries,
the page and the counts.

- `q`: up to 20 characters, trimmed and upper-cased. It must match `^[A-Z0-9/]*$`, so it can't
  carry a `LIKE` wildcard and needs no escaping. It matches `players.callsign LIKE '%' || q || '%'`
  or an approved alias (`EXISTS` on `player_aliases`).
- `status`: `active`, `suspended`, `deleted`, or absent for all.
- Last seen is `MAX(last_seen_at)` from that account's `sessions` rows, ended ones included until
  `prune` clears them. With no rows it is `null`, shown as "not known".
- Organiser is `EXISTS` on `organisers`.

**Rationale**: SC-007 asks for 5,000 accounts. A `LIKE '%…%'` scan of 5,000 short rows, plus an
indexed lookup per row shown, is well within the free plan's limits on CPU and rows read per
request. Paging in SQL keeps the response small whatever the size of the installation.

**Alternatives considered**: sending every account to the browser and filtering there, as
Activity's member list does. That is fine for a few hundred accounts but not for SC-007, and it
would send deleted callsigns to the browser for no reason.

## R6 - The member page reads only what's needed, never secrets

**Decision**: `GET /organiser/accounts/:callsign` returns:

- the account: callsign, status, registration date, organiser or not;
- a sign-in summary: live sessions and last seen (counts and dates only);
- aliases and alias requests (the same queries as `accountView`);
- entries (`entrySummaries`);
- the last 50 uploads from `imports`: when, source, mode, status, received, accepted, duplicates,
  rejected, removed;
- the history: the last 50 `audit_log` rows whose target is the callsign and whose action is
  `entrant.suspend`, `entrant.restore`, `entrant.delete`, `recovery.issue`, `organiser.grant` or
  `organiser.remove`. Each has its actor, time and reason. An `entrant:<id>` actor is shown as
  "the member";
- `deletion`: the contests the account would be rescored out of, and the final contests whose
  results stay (R7);
- `actions`: which of suspend, restore and delete this organiser may take, each with the reason it
  can't be taken where it can't.

Migration 0024 adds `CREATE INDEX audit_log_target ON audit_log (target, at)`, so the history
doesn't scan the whole audit log.

The view selects named columns only. It never reads `credentials` (access keys and recovery
codes), `sessions.token_hash`, `qrz_links` (`key_hash`, `key_tail`, `sealed_key`) or any contact
rows (FR-005). A test asserts that the response
contains none of those columns' values.

**Rationale**: the spec's story 2 matches `entrants show`. Adding uploads and history lets an
organiser see why an account was suspended without the command line. Computing `actions` on the
server keeps the rules in one place; the UI only displays them. The server still re-checks every
write (R3).

**Alternatives considered**: reusing `accountView` whole. It includes session ids, avatar
state and Year on the Air choices, which are the member's own view and not needed here.

## R7 - What the deletion confirmation lists

**Decision**: the confirmation is built from the member page's `deletion` field, using the same
conditions as `deleteAccountStmts`:

- **rescored**: contests with status `open`, `closed` or `judging` where the account has an entry
  that isn't withdrawn (the `rescore_requests` condition);
- **withdrawn without rescoring**: entries in `draft` contests (the `UPDATE entries` condition);
- **kept**: contests with status `final` where the account has an entry. Their results stay as
  published.

The fixed list of what goes (sign-in, sessions, photos, Bingo cards, QRZ links and records,
activity summary, aliases, alias requests, the organiser role) is wording in the UI contract, kept
next to `deletion.ts` by a comment in both places.

**Rationale**: FR-008 asks for named contests. Taking them from the same conditions means the
confirmation can't promise something the deletion won't do.

## R8 - Write rules

**Decision**: every write goes through `organiserWrite`, which applies the same-origin check,
organiser access, the body limit, the organiser rate limit and the daily allowance. Every write
needs `reasonOf` (1–300 characters). Delete also needs `confirmOf(body, callsign)`. Suspend and
restore need no typed confirmation: they can be undone, and the spec asks only for a reason.
Refusals use the existing `ORGANISER_REFUSED` code, and `OrganiserRefusal` gains these reasons:

- `self`
- `target_organiser`
- `not_active`
- `not_suspended`
- `already_deleted`
- `not_found` (a 404 where the callsign has no account)

**Rationale**: the same rules as every other organiser action (024 contracts/http.md), so the
dialogs, error display and rate limits need no new kind of handling.

## R9 - Sign-in and uploads after a suspend or delete

**Decision**: no new code. Suspend revokes every session in its batch, and delete removes them.
Every request already re-checks the session and refuses a suspended or deleted account. An upload
still being received needs a session for each batch, so its next batch is refused and it never
completes. The tests cover both, including an upload started before a suspend.

**Rationale**: SC-004 and the spec's edge case are already met by 004 and 005's session handling.
The plan only proves it.

## R10 - The web pages

**Decision**: two lazy pages in `apps/web/src/organiser/`, loaded like Newsletter (031) so the
main chunk doesn't grow:

- `Accounts.tsx`: a search box and a status filter that write `?q=&status=&page=` into the
  address, so the back button and links keep the view. The counts sit by the filter. A table has
  columns for callsign (linked), status, organiser, registered and last seen. Previous and Next
  links page through it.
- `Account.tsx`: a section for each part of R6. Actions use the existing `ConfirmDialog`: suspend
  and restore take a reason; delete takes the typed callsign and a reason and lists R7's contests.
  Where `actions` refuses, the page shows the reason in text, with a link to the organiser's own
  account settings or to the Organisers section, instead of a disabled button with no
  explanation.

The organiser overview gains a half-width Accounts card that links to the list, like the
Activity card. `/organiser` itself is unchanged; the counts load on the Accounts page.

**Rationale**: the existing patterns: `ConfirmDialog` for every organiser write (024
contracts/ui.md), state in the address (Activity), and lazy organiser chunks (the bundle check).

## R11 - Out of scope: the last organiser deleting their own account

The existing self-delete (`POST /me/delete`) removes the organiser role with the account, so the
only organiser could delete their own account and leave the site with none. That is how 024 built
it, and this feature doesn't touch it: FR-011 sends organisers to that self-delete. The command
line can always make a new organiser (`organisers add`). It's recorded here so the owner can decide
whether to guard it as a separate change.

**Settled 2026-12-23 (owner: "fix the last organiser self-delete"), as a change after 038:** the
self-delete is refused with `ORGANISER_REFUSED`, reason `last_organiser`, while the account is the
only organiser; the message says to make another organiser first. The check runs before the batch
and again at its head (`deleteOwnAccount` in `apps/worker/src/entrants/deletion.ts`), so two
organisers deleting themselves at the same moment leave one. `entrants delete` on the command line
is unchanged.
