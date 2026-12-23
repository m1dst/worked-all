# ADR-0042: Organisers suspend, restore and delete accounts in the site

**Status:** Accepted · **Date:** 2026-12-23 · **Spec:** 038 · **Research:** 038 R1–R11

## Context

Spec 024 put organiser work in the site, but only approvals and contests. Listing, suspending,
restoring and deleting accounts stayed on the command line (`entrants list|show|suspend|restore|delete`).
Spec 030's Activity members list hides suspended and deleted accounts and has no actions. On
2026-12-23 the owner noted that an organiser couldn't see everyone registered on the site or
remove them with their data.

Deleting an account already worked: `deleteAccount` (apps/worker/src/entrants/deletion.ts) is
shared by the self-delete and the command line. What was missing was a way to reach it from the
site, with guards against an organiser removing themselves or another organiser.

## Decision

- **An Accounts page in the organiser site.** `/organiser/accounts` lists every account (50 a
  page), searchable by callsign or approved alias and filtered by status.
  `/organiser/accounts/:callsign` shows one account's sign-in, aliases, entries, uploads and
  history, and offers Suspend, Restore and Delete account, each with a reason and a confirmation
  dialog. Delete also needs the callsign typed. It's called Accounts because
  `/organiser/members/*` is already the club membership sync.
- **One service for the site and the command line.** `apps/worker/src/entrants/moderation.ts`
  holds `suspendAccount`, `restoreAccount` and `deleteAccountAsOrganiser`. The CLI commands call
  it with the organiser guard off, so their output and exit codes are unchanged. `deleteAccount`
  is split into `deleteAccountStmts`, so the site's delete writes exactly the same rows as the
  self-delete and the CLI (SC-003, tested).
- **The guard is inside the batch.** Every action's D1 batch starts with a precondition statement
  that fails with `json('refused')` when the account isn't in the expected state, or, on the
  site, is an organiser. D1 runs a batch as one transaction, so nothing is written. **Measured
  2026-12-23** (T002, `apps/worker/test/organisers/guard-batch.test.ts`): on the Workers pool's
  D1 the batch rejects with "malformed JSON" and none of its statements is applied, for both the
  organiser and the status conditions. The service then re-reads the account and refuses with the
  reason (`target_organiser`, `already_deleted`, `not_active`, `not_suspended`).
- **Safeguards.** An organiser can't act on their own account from this page; they're sent to
  their account page. They can't suspend or delete another organiser until that person's role is
  removed. A suspended organiser can be restored. Restoring a deleted account stays with
  `recovery issue`.
- **Told to every organiser.** Each action writes an organiser notice (migration 0024 adds the
  kinds `entrant.suspend|restore|delete`) and, from the site, emails the organisers. A CLI action
  writes the notice "… from the command line" but sends no email.

## Consequences

- One migration (0024): `organiser_notices` is rebuilt with the new kinds, and an index on
  `audit_log (target, at)` serves the account history.
- Two organisers acting on the same account at once produce one change, one audit row and one
  notice. No lock or Durable Object is needed (Principle I).
- The command line keeps no organiser guard (FR-017), so an operator can still act on an
  organiser's account there.
- **The last organiser (R11), settled 2026-12-23 as a follow-up change:** the self-delete
  (`POST /me/delete`) is refused while the account is the only organiser, so the site is never left
  with none. The guard heads the deletion's batch, as the precondition above does, so two
  organisers deleting themselves at once can't both go. The command line's `entrants delete` stays
  unguarded.

## Alternatives considered

- **Check, then write separately**: leaves a gap in which one organiser promotes the target
  while another deletes it.
- **A trigger on `players`**: would also block the command line and the self-delete.
- **A guard row with a failing `CHECK`**: the fallback if D1 hadn't aborted the batch. Not needed.
- **Actions on the Activity members list**: that list is about taking part and hides suspended
  and deleted accounts.
