# Research: Switching the primary callsign to an alias

Decisions for [plan.md](plan.md). Each has the decision, why, and what else was weighed. File
references are to the code as of `main` at 6384398 (2026-12-24).

## R1. Sign-in under an approved alias: a radio-kit change, opt-in

- **Decision**: change `@sdarc/radio-kit` (repo `radio-kit`, v0.11.1) and release **v0.12.0**:
  - a new `AuthPolicy.signInWithAliases?: boolean`, default `false`;
  - when it is on, the login query (`SELECT_LIVE_KEY`, `src/auth/auth.ts:75-76`) and the recovery
    query (`:265-266`) match `p.callsign = ?1 OR p.id = (SELECT player_id FROM player_aliases WHERE
    callsign = ?1 AND status = 'approved')`, and return `p.id` and `p.callsign`;
  - `newSessionStatement` (`:94-101`) and `principalFor` (`:104-113`) take the player id instead of a
    callsign, for both products. Today they look the player up by the typed callsign, so an alias
    would create a cookie with no session behind it;
  - audit facts for login and recovery carry the primary, not what was typed.

  Worked All turns the flag on in `apps/worker/src/identity.ts` and adopts the release with
  `npm run kit:switch -- --tag v0.12.0` (ADR-0020).
- **Rationale**: constitution Principle VI puts sign-in in the kit and forbids local patches. The kit
  already reads `player_aliases` (principal aliases, registration's uniqueness check), so both
  products have the table. The flag keeps War Machines' behaviour (pinned at v0.10.0) its own
  decision. Revoked or unknown aliases match no row, so they reach the existing
  `INVALID_CREDENTIALS` and `RECOVERY_INVALID` paths: the same message as a wrong key (FR-011).
- **Rate limits**: unchanged. The per-callsign failure bucket stays keyed by the typed callsign, so
  each alias has its own bucket (20 failures an hour). With 128-bit keys and the per-client limit
  of 30 an hour this adds nothing an attacker can use, and failures never lock the owner out
  because only failures count.
- **Release steps**: `npm run release:check` in the kit, then the owner pushes the tag (only the
  owner tags, ADR-0020). Worked All's PR depends on the tag existing.
- **Alternatives**: a Worked All wrapper that maps an alias to the primary before calling the kit's
  login (a local patch of kit behaviour, against Principle VI); always-on alias sign-in in the kit
  (changes War Machines without its say).

## R2. The remembered sign-in follows the primary

- **Decision**: in `apps/web/src/lib/app-state.tsx`, once a principal is known (from `/auth/me` or
  the remembered login), relabel the remembered key when its callsign differs from
  `principal.callsign`: `keyStore.remember(principal.callsign, saved.accessKey)`.
- **Rationale**: the key does not change in a switch. With alias sign-in (R1) the old callsign still
  works anyway, but relabelling keeps the device tidy and survives a later revoke of the old call.
  `SignIn.tsx:28`, `Recover.tsx` and `Account.tsx` already store the server's `principal.callsign`.
- **Alternatives**: a `relabel()` helper in the kit store (not needed for one call).

## R3. The switch itself: one guarded batch

- **Decision**: one `db.batch`, led by a precondition statement in the style of
  `entrants/moderation.ts:47-90` (`preconditionStmt` / `runGuarded`), which aborts the whole batch
  when it fails:
  1. precondition: `players.callsign` is still the old primary, the player is not deleted, an
     approved alias with the new callsign belongs to the player, and, for an entrant's own switch,
     `player_identity.primary_changed_at` is NULL or more than 24 hours ago (FR-016, FR-017);
  2. delete any revoked `player_aliases` row holding the old primary (registration allows such
     rows; `approveStmts` drops them the same way, `entrants/aliases.ts:100`);
  3. `UPDATE player_aliases SET callsign = <old primary> WHERE id = <alias row>`;
  4. `UPDATE players SET callsign = <new primary>, updated_at = <now> WHERE id = <player>`;
  5. `INSERT OR IGNORE` the `player_identity` row from the old primary (before step 4 in the batch),
     then set `primary_changed_at = <now>`;
  6. an `alias_requests` history row for the old primary: status `approved`, decided by the actor,
     reason "Primary callsign switched to <new>";
  7. the audit row (`entrant.primary`), `playerRescoreStmt(db, playerId, 'alias', now)`,
     `bumpPlayerContestsStmt`, and, when an organiser switched, the entrant's account notice (R8).
- **Rationale**: each table's `UNIQUE (callsign)` is checked per statement. Step 3 runs while the
  old primary is in `players` only and the new one in `player_aliases` only, so no statement
  collides; uniqueness across the two tables is enforced in code (`holderOf`), and the batch keeps
  it. Nothing references `player_aliases.id`. A D1 batch is one transaction, so a refused
  precondition leaves nothing half-switched. Checking `meta.changes` afterwards would be too late.
- **Alternatives**: a temporary callsign value in three updates (unneeded with this order); two
  separate requests (not atomic).

## R4. Re-uploads after a switch: a stable fingerprint base

- **Decision**: a record with no `STATION_CALLSIGN` or `OPERATOR` (station source `assumed`) takes
  its fingerprint's station part from the base (`baseCallsign`) of
  `player_identity.fingerprint_callsign`, set once to the registered callsign and never changed. Its stored `station_call` is the current primary, so the
  display follows the switch. That callsign is exposed on the principal as `fingerprintCallsign` so the
  browser's fingerprints (`apps/web/src/pages/Upload.tsx:210-216`, `upload/preview.ts:163-168`,
  `playground/score.ts:212-222`) stay equal to the server's (`scoring/checks.ts:79-87`).
- **Rationale**: contacts are keyed `(player_id, fingerprint)`, and the fingerprint is
  `STATIONBASE|WORKED|TIME|BAND|MODE` (kit `qso.ts:229-232`). Today an assumed record stored as
  `2E0WHQ|…` would come back as `M9WHQ|…` after a switch: a new key, so the contact counts twice in
  merge mode. Replace mode excludes the old copy only in the replaced contests. With a fixed base,
  players who never switch get the same fingerprints as today, so no stored data changes. Records
  that name the old call keep resolving to it, because it stays an approved alias.
- **Alternatives**: looking up stored copies under every callsign the account has held (extra reads,
  and the browser cannot reproduce it); a column on `players` (the kit's tables are adopted exactly,
  `specs/004-…/research.md`).

## R5. Lists count any approved callsign: a Worker change, engine unchanged

- **Decision**: all in `apps/worker/src/entries/context.ts`:
  - `memberPeriodsSql` takes the player id and matches `value = <primary> OR value IN (SELECT
    callsign FROM player_aliases WHERE player_id = ? AND status = 'approved')`;
  - `listsFromRows` takes the primary and the sorted approved aliases, and filters shipped lists on
    that set;
  - the entrant's `lists` is the union over the callsigns; the **group** comes from the first
    callsign, in the order primary then aliases alphabetically, that has a grouped entry, walking
    lists in the rule's order within each callsign. That honours "the primary decides" across
    lists, not only within one;
  - every caller passes the player (entering, re-run eligibility, the contests and scoring routes,
    `rerun/run.ts`, `scoring/snapshot.ts:46,118`, `buildContext`).

  `rescore-scan.ts:163` (a list change re-scores the entrants it names) also matches approved
  aliases, so adding an alias's callsign to a list re-scores its account.
- **Rationale**: the engine sees membership through `EntrantContext.lists` (`compile.ts:553-556`:
  `inList` is `e.lists.includes(name) || …`), so filling `lists` from every callsign gives the
  right `inList` and `notInList` with no engine change. Every scoring path shares these functions,
  so a full rebuild still equals incremental scoring (Principle IV).
- **Group is stored at entry**: `entries.grp` is set when the entrant enters (`service.ts:185`) or
  an organiser sets it, and is not re-derived later. So a switch never changes an entrant's group
  (User Story 4, scenario 1), and the group rule above applies when entering. 040 does not add
  re-derivation.
- **Worked stations are out of scope**: `isMember` for the station worked
  (`packages/rules-engine/src/registry/fields.ts:141-144`) checks the worked call against the
  members list. It does not, and will not, map other players' aliases: the club lists the
  callsigns it means. The spec's assumptions say so.
- **No engine version bump**: no new engine primitive. A bump would make every stored score,
  including final contests that cannot be rewritten, show as different in `scoring rebuild`.
- **Alternatives**: teaching the engine about aliases (needs an alias map in reference data, and a
  version bump); rewriting stored list values (loses which callsign was listed).

## R6. The first deploy re-scores live contests, with a changelog count

- **Decision**: a one-off step in the scheduled run, `queueAliasListRescore` in
  `apps/worker/src/scoring/alias-lists-040.ts`, called from `runRefdataJobs` before scoring is
  checked. Unless the setting `scoring.alias-lists-040` exists, it writes, in one batch, for each
  contest in status `open`, `closed` or `judging`:
  - a `changelog_entries` row, kind `list`, text "Club lists now also count an entrant's approved
    other callsigns.", `detail_json` `{"version": "aliases@040"}`;
  - a `rescore_requests` row, kind `list`, `detail_json` `{"list": "aliases", "revision": "040"}`,
    with no `values`, so the scan queues every entry of the contest (`rescore-scan.ts:98-107`);
  - the setting, so it never runs again.

  When a request completes, `completeRequests` (`rescore-scan.ts:236-250`) finds the changelog
  entry by `list@revision` and appends "N entrants' totals changed."
- **Rationale**: FR-009a and Principle V want the change shown publicly. This reuses the existing
  list path with no new kind. The runner (039) drains it within minutes. Final contests are not
  touched. Once done it costs one settings read per run (it can share `scoringDueAndSwitch`'s query).
- **Not in the migration**: restore (radio-kit `ops/restore.ts`) applies migrations newer than the
  backup and then checks every table's row count against the backup. A migration that adds rows to
  existing tables would make restoring any pre-040 backup report differences (found in T007's run:
  `backup.node.test.ts`). With the setting, restoring a backup taken after the step keeps the
  setting and does not repeat it; restoring an older one repeats it once, which is right for that
  data.
- **Alternatives**: rows inserted by migration 0026 (breaks restore verification, above); an admin
  command run after deploy (easy to forget); per-player requests for players with aliases only
  (narrower, but no changelog entry).

## R7. Links under an old callsign reach the entrant

- **Decision**:
  - the entrant API (`public/entrant.ts:62-72`) resolves the primary or an approved alias, as
    wrapped does (`wrapped/view.ts:48-65`). Under an alias it returns an uncached
    `{redirect: <primary>}`, and the SPA replaces the URL (`navigate(…, {replace: true})`, as
    `wrapped/Story.tsx:42`);
  - avatars (`http/routes/avatars.ts:95-104`) resolve aliases in SQL and serve the image;
  - wrapped's ETag (`view.ts:63`) gains the callsign, so a switch refreshes it.
- **Rationale**: an HTTP 301 on a JSON API does not change the address bar, and permanent redirects
  are cached even though an alias can later be revoked.

## R8. Telling the entrant: an account notice

- **Decision**: a new `account_notices` table (migration 0026), one row per player, modelled on
  `avatar_notices` (`migrations/0015_avatars.sql:30-37`): kind `primary-switched`, the old and new
  callsigns, the organiser's reason, the time. The account page shows it until dismissed (`POST
  /me/notices/dismiss`), as avatars do.
- **Rationale**: there is no general notice to entrants; `organiser_notices` is for organisers. One
  row per player is enough: a later switch replaces it.

## R9. History and export follow the account's callsigns

- **Decision**: the organiser account history (`entrants/accounts.ts:175-179`) and the data export
  (`entrants/export.ts:24-25`) match audit targets under every callsign the account has held: the
  primary, its `player_aliases`, and its `alias_requests` (which keep revoked calls after
  re-approval deletes their rows). For a call that is no longer the account's, only alias actions,
  or rows whose `detail_json` names the player, count, because someone else may hold it now.
  `entrant.primary` joins `HISTORY_ACTIONS`.
- **Rationale**: audit rows keep the callsign text they were written with (spec assumption). The
  `audit_log_target (target, at)` index serves `target IN (…)`.

## R10. QRZ keys on the device follow the player, not the callsign

- **Decision**: device keys move from `wa.qrz.<primary>.<linkId>` to `wa.qrz.<playerId>.<linkId>`
  (`apps/web/src/upload/qrz/device-keys.ts`; `deviceKeyName` already takes a number). On read, a
  missing id key is looked up under the principal's callsign and aliases, copied, and the old entry
  removed.
- **Rationale**: the owner part is `principal.callsign` today (`Account.tsx:292`, `Upload.tsx:248`),
  so a switch would orphan every saved key (FR-012). The player id never changes.
- **Changed in implementation (US3)**: the owner is the registered callsign
  (`player_identity.fingerprint_callsign`), not the player id. The browser never sees a player id
  (the API leaves it out on purpose), the registered callsign never changes either, and every key
  saved before 040 is already under it (the primary could not change), so nothing has to move.
  `adoptDeviceKeys` still moves any key found under the account's current callsign or aliases.

## R11. Published results show one callsign per entrant

- **Decision**: adjustments beside published results (`public/results.ts:86-90`) take the callsign
  from that revision's `result_rows` row for the player, falling back to the live callsign.
- **Rationale**: the rest of the table is the published text (spec 007), so a switch would otherwise
  show two callsigns for one entrant.

## R12. The entrant's daily limit lives beside the fingerprint base

- **Decision**: `player_identity.primary_changed_at`, checked in the switch's precondition (R3) and
  set in the same batch. Organisers skip the check.
- **Rationale**: atomic with the switch, so it also serves FR-017. `consumeLimit` uses fixed windows
  and counts before success; `audit_log` has no index on action or actor.

## R13. Showing the change within a minute

- **Decision**: nothing new. `bumpPlayerContestsStmt` refreshes every contest page the player
  appears on, and the site version follows. `/me` and `/organiser` writes already wake the scoring
  runner (039 `WAKE_PREFIXES`), so the re-score in R3 starts at once.
- **Rationale**: live pages join `players.callsign` when read, so they show the new primary as soon
  as their cache version moves.

## R14. Release and rollback

- **Decision**: two steps. First the kit PR and tag v0.12.0 (the owner pushes the tag). Then one
  Worked All PR: `kit:switch`, migration 0026, the switch, alias sign-in, lists, redirects, notices,
  history, device keys and UI.
- **Rollback**: revert the Worked All PR and redeploy. Migration 0026 only adds two tables and queues
  re-scores, so nothing needs restoring. Primaries already switched stay switched, and the old code
  handles them (it reads `players.callsign`); sign-in falls back to the primary only.
