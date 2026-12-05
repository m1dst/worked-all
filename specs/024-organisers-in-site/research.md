# Research: Organisers in the site

## R1. How the command line reaches the database, and what "one implementation" means

- **Finding:**
  - Every CLI opens D1 through radio-kit's `openD1` (wrangler's platform proxy). Local runs use
    Miniflare state; `--env remote` uses remote bindings.
  - The CLI then runs the worker's own service functions against that database. There is no HTTP
    admin API.
  - Some logic lives only in the scripts:
    - the status report (`scripts/admin/status.ts`);
    - recovery-code issuing (inline in `scripts/entrants/commands.ts`);
    - contest registration (`registerFromFile` in `scripts/refdata/commands.ts`);
    - the pending alias query.
- **Decision:** move each into `apps/worker/src/…` as a pure service (`(db | store, input) →
  result`, throwing a typed refusal). The CLI becomes a thin formatter of the same result. The site
  calls the same function.
- **Rationale:** constitution VI and FR-012/FR-017. The two can't drift, and tests can compare
  them directly.
- **Alternatives considered:**
  - A worker admin API that the CLI calls over HTTP. Rejected: the CLI would need credentials, and
    remote-only use would break local workflows.

## R2. Actor strings in the audit trail

- **Finding:** the CLI's actor is `--as`, otherwise `$WA_ORGANISER`, otherwise `organiser`. The
  prefix is applied inconsistently:
  - the entrants, aliases and results services add `organiser:` themselves;
  - the refdata services store what they are given;
  - admin's own commands add the prefix up front.
- **Decision:**
  - The site's actor is the organiser's **callsign**, so the audit reads `organiser:M0ABC`.
  - A helper `organiserActor(callsign)` returns both forms, `{ name: 'M0ABC', prefixed:
    'organiser:M0ABC' }`, and each call site passes the form its service expects, exactly as the
    CLI does.
  - Parity tests compare stored audit rows from the site and the CLI with the same actor name.
- **Alternatives considered:**
  - Normalising every service now. Rejected: it changes existing audit rows' meaning mid-season.
    Out of scope.

## R3. Where the site can't do what the command line does (constitution I)

- **Finding:**
  - `finalise` and `correct` build a whole contest's revision (standings, awards, certificates).
    Their headers say they run only in local Node.
  - `contest amend` also builds projected standings, re-scoring every entry, before and after.
- **Decision (owner, 2026-12-05):**
  - Finalising and correcting stay on the command line. The site shows `finaliseBlockers` (a few
    counts) and the exact command.
  - The amendment in the site shows the rules-page diff and the validation. The projected
    standings remain a command-line extra, and the page mentions it.
  - Making a contest's overdue timed steps (`advance`, as `results advance`: due steps only) and adjustments (`makeAdjustment`,
    `undoAdjustment`) are single-batch writes, so they are allowed.
- **Alternatives considered:**
  - A sliced background finalise job, and a browser-built revision. The owner chose against both.
    The second would break constitution IV.

## R4. Rules preview and diff

- **Decision:**
  - The browser does the display. It parses the pasted or uploaded file, runs `validateContest`,
    `renderRules` and `rulesViewToMarkdown`, and for amendments `lineDiff` against the stored
    rules, from `GET /organiser/contests/:id`. This is the engine the playground already loads.
  - The server validates again on every write (`/check` returns the same issues for parity, and
    `/draft`, `/publish` and `/amend` refuse invalid documents), so the browser is never trusted.
- **Rationale:** it costs no Worker CPU for rendering, and the issues are identical because it is
  the same engine.
- **Body limit:** rules documents are under 9 KB today (largest preset 8.8 KB), and the general
  16 KB JSON limit is too tight for growth. The rules endpoints accept up to 64 KB. Larger bodies
  get 413 with the limit named.

## R5. Rejecting a held members sync

- **Finding:**
  - There is no reject command today; a held run just stays `held`.
  - `sync_runs.status` has a CHECK constraint (`running, applied, held, failed, superseded,
    confirmed`). SQLite can't alter it without rebuilding the table.
- **Decision:**
  - `rejectSync(store, {runId, actor, reason, now})` sets a held run to `superseded`, which already
    means "never applied", and writes a `members.reject` audit row.
  - The command line gains `members reject <run>`.
  - `heldSyncDetail` returns the run's counts and the additions and removals it would make, from
    the run's stored plan.
- **Alternatives considered:**
  - A table rebuild to add `rejected`. Rejected: a risky migration for a label.

## R6. Recognising organisers on each request

- **Decision:**
  - `requireOrganiser(c)` calls `auth.requireSession(c)`, then `SELECT 1 FROM organisers WHERE
    player_id = ?` (one indexed read). If there is no row, the answer is 404 `not_found`. 404
    reveals nothing (spec edge case; SC-004).
  - Suspended or deleted entrants are refused by the session already.
  - The web learns the role from `GET /me/roles` → `{ organiser, waiting }`, read after sign-in and
    every 5 minutes while an organiser is signed in. Non-organisers get `{organiser:false}` with no
    count.
- **Rationale:** FR-006 (removal takes effect on the next request) with no cache to invalidate.

## R7. Email on the free plan

- **Finding (Cloudflare docs, read 2026-12-05):**
  - **Binding:** Workers bind with `[[send_email]] name = "EMAIL"`. The structured API is
    `env.EMAIL.send({to, from, subject, text})`.
  - **Free plan:** sending is free only to addresses verified in the account (Email Routing
    destination addresses). Other recipients fail with `E_RECIPIENT_PLAN_RESTRICTED`. Verified
    sends don't count against quotas.
  - **Sender:** the address must be on a domain onboarded for Email Service in the same account.
- **Decision:**
  - **The binding is optional:**
    - The worker checks `env.EMAIL`. Without it, the email panel says "Email isn't set up for this
      site" and how to set it up (guide section).
    - The sender address comes from installation settings (`ORGANISER_EMAIL_FROM`).
    - The binding is added to `wrangler.jsonc.example` commented out, and the setup guide explains
      onboarding the domain.
  - **Adding an address** stores it and tries a test email:
    - If sending fails with a verification or plan error, the panel says the owner must verify the
      address in Cloudflare (Email Service → Destination addresses), and offers "send a test
      again".
    - The address stays stored (owner-accepted) and is used once it works.
  - **Failures** are recorded as an organiser notice with the error code only. They never
    break the request or job.
- **Alternatives considered:**
  - A third-party mail API. Rejected by the owner (no outside services; free).
  - Requiring Workers Paid. Rejected (constitution I).

## R8. Privacy of organiser email (constitution VII exception)

- **Decision:**
  - The address lives in `organisers.email`, so removing the role deletes it (row deleted), and
    account deletion deletes the row.
  - The address is shown only to organisers on the organiser page (others' addresses masked, for
    example `m…@example.org`). Only its owner sees it in full and edits it.
  - It is included in that organiser's `/me/export`.
  - It is never written to audit detail or logs. The audit records `organiser.email` with
    `{set: true|false}`.
- **Rationale:** the owner accepted storing organiser emails on 2026-12-05. This is the minimum
  that delivers email.

## R9. The digest

- **Decision:**
  - A new light job, `organiser-digest`, in `SCHEDULE`, due daily at 07:00 UTC. It runs before
    `scoring` in the list and is light (one status batch plus up to 10 sends; sending is I/O, not
    CPU).
  - For each organiser with an address, it computes the current waiting items' keys and compares
    them with `organisers.digest_keys` (what that organiser was last told). It sends only when a
    new key appears, then stores the keys and `digest_sent_at`.
  - Each item key is `code` + count bucket, for example `aliases-pending:3`. A rise in count is new.
  - Once a day keeps the volume tiny and meets FR-019.
  - Organiser-list changes send straight away within the request, after the database batch,
    wrapped so that failures only add a notice (FR-020).

## R10. Confirmations and reasons

- **Decision:**
  - Every write takes a `reason` (1–300 characters, as the CLI).
  - Publishing, amending, an overdue step and granting or removing need `confirm: <contest id |
    callsign>` in the body, typed by the organiser in an accessible dialog. This matches the CLI's
    "type the contest id" for amendments.
  - The server checks that `confirm` matches the target.
  - Approvals (alias, sync, recovery) use a simple confirm dialog with a reason.

## R11. Rate limits and write allowance

- **Decision:**
  - A new limit `organiserWrite` of 300 per hour per player, through radio-kit `consumeLimit`.
  - Writes check `uploadsOpen`-style headroom (`rowsWrittenToday` against the daily allowance) and
    refuse with the entrants' message when it is exhausted (spec edge case). Reads are unaffected.
