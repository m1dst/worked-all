# Research: Entrants and Entry (004)

All decisions below were made on 2026-12-02. War Machines facts come from a survey of
`L:\Projects\Radio\SDARC\WarMachines` at its current `main` (file references are relative to it).

## R1. Pull radio-kit's `auth`, `http` and `web` forward into the local kit

- **Decision**: extract War Machines' auth (`packages/shared/src/keys.ts`,
  `apps/worker/src/auth/{crypto,session,guards}.ts`), HTTP plumbing (`apps/worker/src/http/*`, the
  generic error codes) and web plumbing (`apps/web/src/lib/{router.tsx,api.ts,remembered-key.ts}`,
  `components/{KeyDialog,RememberKey}.tsx`) into the **local, unpublished** radio-kit as
  `src/auth`, `src/http` and `src/web`, doing 001 tasks T060–T063, T065–T068, T070, T078 and T081.
  `imports` (T064, T069) stays for 005. Switching War Machines onto the kit (T071–T073,
  T082–T083) stays in 001 behind its owner gate, untouched by 004.
- **Rationale**: constitution VI forbids a Worked All copy; 003 set the precedent (dxcc diff and
  update pulled forward). War Machines is live, so its migration needs its own PR and CI.
- **Alternatives**: copy the code into Worked All and move it later (a diverging copy, which VI
  forbids); wait for 001 US3 to be released (blocks the first live contest).

## R2. Kit API: identity plus product policy, no product literals

- **Decision**: `createAuth(identity, policy)` where `ProductIdentity` is 001's contract
  (`productId`, `keyPrefix`, `cryptoDomain`, `sessionCookie`, `ipHashFallbackSaltRoot`, …) and
  `AuthPolicy` carries the values products legitimately differ on:
  - `limits`: named fixed-window rate limits;
  - `mayRegister(db, callsign) → { ok } | { ok: false, code }` (registration mode, decided by
    the product);
  - `turnstileOn`: the actions that need the human check (`register`, `recover`);
  - `audit(db, entry) → D1PreparedStatement`: the product writes its own audit row.

  War Machines' values reproduce today's behaviour exactly. Its golden verifiers, cookie string and
  key format are pinned by the characterisation tests in 001 T062.
- **Rationale**:
  - War Machines' rate limits, modes and Turnstile use differ from 004's spec (FR-006–FR-008).
  - Worked All's `audit_log` (003) has `target`/`reason`/`detail_json` columns, while War
    Machines' has `subject`/`details_json`. An injected statement builder lets each keep its
    schema with no migration.
- **Consequence**: 001's `contracts/schema.md` drops `audit_log` from the kit-required tables. The
  kit writes audit rows only through `policy.audit`. 004 updates that contract and notes it in the
  kit's CHANGELOG.
- **Alternatives**:
  - Rename Worked All's audit columns: churns 003 for no gain.
  - Make the kit write both shapes: product knowledge leaks into the kit.

## R3. Key, recovery code, session and verifier formats

- **Decision**: unchanged from War Machines, parameterised by identity:
  - Keys and codes are 17 random bytes as 26 Crockford base32 characters (130 bits), shown as
    `WA-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX`. Input is normalised loosely (case, spaces, dashes,
    I/L→1, O→0).
  - The verifier is `sha256:` + SHA-256(`worked-all/access-key/v1\0` + raw); recovery codes use
    their own domain.
  - The session token is 32 random bytes in hex, stored as SHA-256(`worked-all/session/v1\0` +
    token). The cookie is `__Host-wa_session` with `Path=/`, `Secure`, `HttpOnly` and
    `SameSite=Lax`. Sessions have an absolute 30-day expiry; `last_seen_at` is touched at most
    hourly.
  - Recovery codes are single use and expire after 72 hours.
- **Rationale**:
  - ≥ 128 bits (constitution VII).
  - The domain separation makes a `WM-` key fail under Worked All and a `WA-` key fail under War
    Machines (spec edge case). The kit detects a foreign prefix and returns a hint-bearing
    `INVALID_CREDENTIALS` detail, `wrongProduct: true`.
  - A slow KDF is unnecessary for 130-bit random secrets and would break the 10 ms budget (War
    Machines ADR-0004).
- **Alternatives**: PBKDF2/Argon2 (CPU budget, no security gain at this entropy); a server pepper
  (breaks backup and restore portability).

## R4. Registration modes and Worked All's limits

- **Decision**:
  - Modes are `open`, `lists` (default), `allowlist` and `closed`, stored in a new `settings`
    table (`registration.mode`) and read on each request (one small query; implementation dropped the planned 30 s cache so an organiser's change applies at once and tests stay deterministic).
  - `lists` admits a callsign with an open period on `members` or `invited` (003's
    `list_periods`, one indexed query) or on `registration_allowlist`.
  - Limits, all fixed windows:

    | limit | count | window |
    |---|---|---|
    | `register-ip` | 5 | 1 h |
    | `login-fail-call` | 20 | 1 h |
    | `login-fail-ip` | 30 | 1 h |
    | `recover-ip` | 10 | 1 h |
    | `recover-fail-call` | 20 | 1 h |
    | `entrant-write` (per entrant, for entries, declarations and alias requests) | 120 | 1 h |

  - Turnstile is required on register and recover when `TURNSTILE_SECRET_KEY` is set. The site key
    is exposed by `GET /config` only then.
- **Rationale**:
  - The spec defaults (Assumptions, SC-008: at most 20 key attempts per callsign per hour).
  - `lists` matches D2 and stops squatting by non-members without organiser work.
- **Alternatives**: War Machines' 10 per 15 minutes (40 per hour, above SC-008); a members-only
  mode (invited clubs need it too).

## R5. Kit tables, adopted as-is, plus Worked All's additions

- **Decision**: migration `0002_entrants.sql` creates the kit-required tables exactly as 001
  `contracts/schema.md` lists them (`players`, `player_aliases`, `credentials`, `sessions`,
  `registration_allowlist`, `rate_limits`). Players have **no** `display_name` column (constitution
  VII). Worked All adds `settings`, `alias_requests`, `contests`, `entries` and
  `declaration_changes` ([data-model.md](data-model.md)). It rebuilds `rescore_requests` so its
  `kind` CHECK also admits `entrant` (SQLite can't alter a CHECK; copy, drop, rename, in one
  migration).
- **Rationale**: the kit's names are War Machines', so the kit stays schema-compatible (FR-041 of
  001). The UI says "entrant". Alias *requests* get their own table because the kit's
  `player_aliases.status` CHECK is `approved|revoked` only, and widening it would break schema
  parity.
- **Alternatives**: rename to `entrants` (breaks the kit contract); extend the alias CHECK (breaks
  parity with War Machines).

## R6. Deletion keeps the callsign reserved

- **Decision**: on deletion:
  - `players.status = 'deleted'` and the callsign stays.
  - Credentials, sessions and pending alias requests are deleted; approved aliases are revoked.
  - Entries in contests whose status isn't `final` are withdrawn (`withdrawn_by='deletion'`), and
    an `entrant` rescore request is written so 005 deletes their contacts and rebuilds.
  - Final contests are untouched.
  - (2026-12-28) One more `entrant` request, with contest id `*`, always deletes the contacts and
    imports. Before, a member with no entry in an open, closed or judging contest kept them, and a
    contest's rebuild could close its request before it ran.
  - Restoring means the organiser runs `recovery issue` on a deleted player. This sets the status
    back to active and issues a code, and is audited.
- **Rationale**: FR-009, FR-030 and constitution VII. War Machines renames deleted players to
  `DELETED-<id>`, which frees the callsign; Worked All deliberately differs. That is product
  behaviour in the product's deletion code, not the kit's.
- **Alternatives**: War Machines' rename (reopens the callsign); hard delete (loses the reservation
  and breaks foreign keys from final results).

## R7. A minimal contest registry now, full lifecycle in 007

- **Decision**: a new `contests` table holds what entry needs:
  - `id`, `title`, `status` (`draft|published|open|closed|judging|final`), `rules_json`,
    `rules_hash`;
  - `starts_at`, `ends_at`, `uploads_close_at`, `created_at`, `updated_at`.

  The organiser loads a rules document with `npm run refdata -- contest register <file> --status
  <status> --reason …`. This validates it with the engine, writes `contests`, and calls 003's
  `registerContest` with the mapped status: `published` and `draft` → `draft`; `open` → `open`;
  `closed`, `judging` and `final` → `closed`. Both writes go in one batch.

  007 owns time-based transitions and amendments; 008 folds the command into the admin CLI.
- **Rationale**: entering needs the entry rule, declarations, group rule, title and dates. 003 only
  stores reference-data policy. The master spec §11 already names `contests (id, status,
  rules_json, rules_hash, …)`.
- **Alternatives**: read presets from the bundle (the organiser couldn't load new contests); build
  007's lifecycle now (scope).

## R8. Eligibility without the country table

- **Decision**: add an engine function
  `checkEntry(contest, entrant, lists) → { eligible: true } | { eligible: false, rule: string, reason: 'rule' | 'listener' }`.
  - It evaluates `entry.entrants` with `compileEntrantPredicate` over `RefData.lists` only, and
    takes the rule's words from `describeEntrantPredicate`, the function the rules page uses.
  - `checkDeclarationChange` takes a `Contest` instead of a `CompiledContest`, since it only reads
    the contest.
  - The Worker builds the list snapshots with 003's `listSnapshot` and the context with 003's
    `entrantContext`, at entry time, and never loads the country table.
- **Rationale**:
  - A cold country table load measured 3.7–5.5 ms (003), which is too much for a request that
    doesn't need it (FR-034).
  - Same words as the rules page (FR-016, SC-005).
- **Alternatives**: `compileContest` (needs the country table); re-describe the rule in the Worker
  (two wordings could drift).

## R9. Short-wave listener removal (D12)

- **Decision**:
  - **Schema and engine:**
    - Remove `entry.swl` from the rules schema and the `swl` entrant field from the predicate
      vocabulary, `EntrantContext` and `map.ts`'s station-check skip.
    - Validation reports `ENTRY_SWL_REMOVED` when either still appears ("short-wave listener entry
      was withdrawn (decision D12); remove `entry.swl`").
    - Bump `ENGINE_VERSION` to `0.4.0` and the schema document's `$id` revision note. The schema
      name `worked-all/contest@1` is kept, because nothing is published or deployed.
  - **Presets and goldens:**
    - Remove `swl` from all 13 presets, `scripts/make-presets.ts`, `scripts/contest.ts` and the
      fixtures.
    - Regenerate the JSON Schema and the golden rules text, and review every diff (only the
      "Short-wave listeners…" sentence and the "(short-wave listeners welcome)" suffix go).
    - Golden scores must not change (SC-012).
  - **Record:** ADR 0010.
- **Rationale**: constitution III (generic change, ADR, tests, version bump) and VIII (presets
  stay golden).
- **Alternatives**: keep the field but force `false` (dead vocabulary misleads organisers); bump
  the schema to `@2` (no deployed documents to migrate; a second schema adds cost for nothing).

## R10. Entries, groups and declarations

- **Decision**:
  - **Primary key:** an entry is `(contest_id, player_id)`.
  - **Group:** from `entry.groups`:
    - `list-group` uses 003's `entrantContext` at entry time;
    - `declaration:<id>` uses the declared value;
    - with no group rule, the group is null.

    It is stored on the entry and changed only by the organiser (with an audit entry, a changelog
    entry and an `entrant` rescore request).
  - **Status:** `incomplete` while any declaration lacks a value, `active` otherwise, or
    `withdrawn`.
  - **Declaration locks:** `lock: on-first-upload` locks once `first_upload_at` is set;
    `lock: never` locks when uploads close. The engine's `checkDeclarationChange` decides, and each
    change writes a `declaration_changes` row.
  - **First upload:** `first_upload_at` is set by `markFirstUpload(contest, player, at)`, which 005
    calls. It is written only `WHERE first_upload_at IS NULL`.
  - **Automatic entry:** 005 calls `ensureEntry(contest, player, now, 'auto')` when an upload is
    accepted.
- **Rationale**: FR-015–FR-023, and a single code path for explicit and automatic entry.
- **Alternatives**: groups re-derived on every score (the entry would move between club boards
  silently when lists change, contradicting the spec's edge case).

## R11. Organiser CLI

- **Decision**:
  - A new `npm run entrants -- <command>` (`scripts/entrants.ts` and
    `scripts/entrants/commands.ts`), built on the same pieces as `npm run refdata`:
    - `openD1` with prepared statements;
    - the `--env`, `--as`, `--json` and `--yes` options;
    - a confirmation before remote writes;
    - exit codes 0/1/2.
  - Recovery codes are generated with the kit's `auth` helpers in Node (WebCrypto).
  - Commands are listed in [contracts/cli.md](contracts/cli.md).
- **Rationale**: FR-026 and FR-027. War Machines' CLI inlines values into SQL text because the
  wrangler CLI can't bind them. 003 replaced that with `openD1` (constitution VII), and 004 reuses
  it.
- **Alternatives**: extend `npm run refdata` (mixes concerns); War Machines' literal-SQL adapter
  (rejected in 003).

## R12. Web app: React SPA served by the Worker's static assets

- **Decision**:
  - **Stack and serving:**
    - New workspace `apps/web`: React 19, Vite 8, TypeScript strict. Runtime dependencies are
      `react` and `react-dom` only (War Machines ADR-0009).
    - The Worker serves `apps/web/dist` through the `assets` binding with
      `not_found_handling: "single-page-application"` and `run_worker_first: ["/api/*"]`.
    - `apps/web/public/_headers` sets the page CSP: `default-src 'self'`; Turnstile's origin only
      in `script-src` and `frame-src`; no inline scripts.
  - **Kit pieces:** the kit's `web` router, API client, remembered-key store
    (`webStoragePrefix: 'wa:'`) and `KeyDialog`.
  - **KeyDialog:** gains an optional password-manager form for FR-039: a read-only callsign field
    with `autocomplete="username"` and the key in a `type=password autocomplete="new-password"`
    field, submitted on Continue. It is additive, so War Machines is unchanged.
  - **Dev workflow:** `scripts/dev.ts` (wrangler dev and Vite with an `/api` proxy) and
    `scripts/e2e-server.ts` (production build, fresh local D1, `wrangler dev` on a fixed port),
    after War Machines'. The generated configs are git-ignored and carry no real ids
    (constitution II).
- **Rationale**: the spec chose full styled pages now (Clarifications). War Machines' stack is
  proven on the Free plan and its plumbing is the kit's `web` module.
- **Alternatives**: server-rendered HTML from the Worker (CPU per page view, no reuse of the kit's
  web module); a framework with SSR (dependencies, constitution I).

## R13. Theme and accessibility

- **Decision**:
  - **Theme:**
    - `apps/web/src/theme.css` defines the §9 tokens (`--wa-navy`, `--wa-blue`, `--wa-sky`,
      `--wa-line`, `--wa-white`, `--wa-ink`) plus derived roles (`--wa-surface`, `--wa-text`,
      `--wa-muted`, `--wa-focus`, `--wa-danger`, `--wa-ok`).
    - Light by default, dark under `prefers-color-scheme: dark`, and a manual choice stored as
      `wa:theme` that sets `data-theme`.
    - System font stack only (no third-party or bundled fonts needed).
  - **Contrast:** `apps/web/src/contrast.test.ts` (after War Machines') parses both theme blocks
    and checks:
    - text on every surface at ≥ 7:1 for body text and ≥ 4.5:1 for other text;
    - focus and control borders at ≥ 3:1.
  - **Playwright:** `@playwright/test` with projects for desktop and a 360 px phone, plus
    `@axe-core/playwright` (WCAG 2.2 AA tags; no serious or critical violations). Checks:
    - no horizontal overflow at 320 px;
    - keyboard-only journeys;
    - the key dialog's focus trap and return.
  - **Component tests:** jsdom and Testing Library.
  - **Focus and errors:** focus moves to the page's `h1` after navigation (the kit router), with a
    skip link. Errors use `role="alert"`, `aria-describedby` and `aria-invalid`.
- **Rationale**: FR-037, FR-038, SC-011 and constitution IX. The War Machines survey found no
  dialog focus test and a hooks-order bug in its profile page; Worked All's account page is
  written fresh with a test for both.
- **Alternatives**: a CSS framework (dependency, tokens elsewhere); colour checks by eye (not
  repeatable).

## R14. Request budget

- **Decision**:
  - **Queries:** each handler does at most one read round trip set and one `db.batch` write.
    Expected worst cases:
    - register: about 6 queries (rate-limit read, mode, list or allowlist check, clash check,
      batch, principal);
    - sign-in: about 4;
    - enter: about 7 (session, contest, entry, lists snapshot ×2, batch).
  - **CPU:** gated in workerd at ≤ 5 ms per request, measured like 003's benches and recorded in
    `docs/FREE_TIER_BUDGET.md`.
  - **Clean-up:** expired sessions, spent codes and stale rate-limit rows are cleared by 003's
    weekly `prune` job, with bounded deletes (≤ 1,000 rows each, through a `LIMIT` subquery since
    D1's SQLite has no `DELETE … LIMIT`).
  - **Measured** (T079): 0.37–0.70 ms CPU and 6–10 queries per request (docs/FREE_TIER_BUDGET.md).
- **Rationale**: FR-034 and SC-009. The `job_state` CHECK lists only 003's jobs, so piggy-backing
  on `prune` avoids rebuilding that table.
- **Alternatives**: a new `auth-cleanup` job (table rebuild for no benefit).

## R15. Public data boundary

- **Decision**:
  - `GET /api/v1/contests` lists published, open and closed contests with title, dates and entry
    summary.
  - `GET /api/v1/contests/:id/entry` returns the entry page model: the rule text and, for a
    signed-in entrant, eligibility, group, declarations and status.
  - Nothing lists registered entrants publicly (FR-035). The entrant list is CLI-only.
  - `GET /api/v1/me/export` returns everything held about the caller (FR-029).
- **Rationale**: FR-029 and FR-035. 006 adds leaderboards, which show entrants with entries.
