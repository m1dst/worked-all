# Worked All Constitution

Worked All is a website, free for non-commercial use, for running amateur radio club "Worked All …" award
schemes: year-long (or shorter) activity contests in which members collect countries, squares,
prefixes, members, parks or anything else a rules document can describe. Every club runs its own
independent installation on Cloudflare's Free plan. These principles govern every specification,
plan, task, and line of code in this repository.

## Core Principles

### I. Free-Tier First (NON-NEGOTIABLE)

- The production runtime MUST consist of exactly one Cloudflare Worker (serving static assets and
  the JSON API) plus one Cloudflare D1 database, and MAY add one SQLite-backed Durable Object
  class that runs background work sooner (ADR-0041). That object MUST hold no data D1 does not
  (only its own scheduling state), MUST stay within the Free-plan Durable Object limits recorded
  in `docs/FREE_TIER_BUDGET.md`, and MUST have the cron as its fallback, so that if it fails, work
  is slower but never lost. No other paid or optional Cloudflare product (KV, R2, further Durable
  Object classes, Queues, Pages Functions) may become a requirement.
- Every request handler MUST be designed to stay within the verified Free-plan limits recorded in
  `docs/FREE_TIER_BUDGET.md` (currently 10 ms CPU per invocation, 50 D1 queries per invocation,
  100 bound parameters per statement, 100,000 Worker requests/day, 5 M D1 rows read/day,
  100,000 D1 rows written/day, 500 MB per database).
- Heavy work (ADIF parsing, whole-contest rebuilds, rules simulation) MUST run in the browser or
  in local Node tooling, never as a single Worker invocation over an unbounded data set.
- Limits MUST be re-verified against official Cloudflare documentation before each release.

Rationale: clubs adopt the project only if it costs nothing and cannot surprise them with bills.

### II. Portable, Club-Owned Deployments (NON-NEGOTIABLE)

- A club MUST be able to fork the repository, run `npm run setup`, and obtain a working
  installation in its own Cloudflare account without editing source code.
- Source code and committed configuration MUST NOT contain account IDs, database IDs, URLs,
  API tokens, secrets, membership data, or club-specific values. Club identity (name, logo,
  clubs/groups, contests) is installation data, not code.
- Setup, deploy, and migration tooling MUST be idempotent and MUST NOT destroy or overwrite
  entrant data or cloud resources automatically. Destructive operations require an explicit,
  typed owner confirmation.
- No installation may depend on a service, licence, or API operated by the original authors.

### III. Contests Are Data, Not Code (NON-NEGOTIABLE)

- Every contest MUST be fully described by a declarative, schema-validated **rules document**
  (see master spec §5). Scoring, eligibility, leaderboards, awards, and the rules text shown to
  entrants MUST all derive from that one document.
- Unofficial awards (fun awards, spec 026), which change no score, place or official award, MAY be
  chosen per contest by an audited organiser setting outside the rules document. They are still
  computed by the engine from stored contacts and reference data (Principle IV) and kept with the
  results revision (Principle V).
- There MUST be no contest-specific code paths (no `if (contest.id === …)`). A scheme that cannot
  be expressed is a missing engine primitive: it is added generically, documented in an ADR, and
  ships with tests and a schema/engine version bump.
- Rules documents MUST NOT contain executable code (no `eval`, no user-supplied JavaScript, no
  regular expressions without bounded complexity). Predicates and point expressions are drawn
  from a closed, documented vocabulary.
- The human-readable rules page MUST be generated from the rules document, with organiser prose
  only for context (aim, spirit, notes). If the generated text and the scoring disagree, that is a
  bug.

Rationale: SDARC has run a different scheme almost every year since 2015, each previously
needing new code or a manual process. The engine's value is that the next scheme needs only a new document.

### IV. Server-Authoritative, Deterministic Scoring (NON-NEGOTIABLE)

- All credits, scores, rankings, and award allocations MUST be computed on the server from
  persisted QSO records, the contest's rules snapshot, and versioned reference data. Client-
  supplied scores are never accepted; browser-side scoring is a preview only.
- The rules engine MUST be a pure TypeScript package with no dependency on React, Cloudflare, the
  network, the clock, or randomness other than an injected deterministic seed.
- Given the same QSO set, rules snapshot, and reference data versions, the engine MUST produce
  byte-identical results regardless of upload order, batch boundaries, or platform. Incremental
  (per-upload) scoring MUST equal a full rebuild; ties MUST be broken by documented stable keys.
- Derived results are rebuildable projections; QSOs + rules + reference data are the source of
  truth.

### V. Published Rules Are Frozen; Results Are Reproducible

- When a contest opens, its rules document is snapshotted and hashed. Later configuration changes
  MUST NOT alter it.
- Reference data (country file, lists) MAY change while a contest is open, but only under the
  update policy its rules document declares: "follow updates" (the default for the country file,
  whose overrides correct real callsigns) or "pinned". Every version applied to a contest MUST be
  recorded with the time applied. Results MUST be rebuilt under it, and the change shown in the
  contest's public changelog. Once a contest's uploads close, its reference data versions are
  frozen.
- An organiser MAY amend an open contest's rules only through an audited command that records the
  reason, the old and new rules hashes, and a public changelog entry shown on the rules page;
  results are then rebuilt. A completed contest's rules can't be amended, and its published
  results are never altered: an organiser's correction is a new, audited and reasoned results
  revision that keeps every earlier revision available.
- Judges' adjustments (adjudication) MUST be explicit, audited, reasoned records layered on top of
  computed results, never silent edits to computed scores. Entrants can see that an adjustment
  was made.
- Final standings and award allocations MUST persist permanently, even after raw QSO retention
  expires (then reported as "not replayable", never as a mismatch).

### VI. Shared Foundations, One Copy

- Generic amateur-radio and platform code (ADIF parsing, callsign/band/mode/time/locator
  normalisation, DXCC lookup, access-key auth and sessions, HTTP plumbing, Cloudflare
  setup/deploy/backup tooling) MUST live in the shared `@sdarc/radio-kit` package used by both
  Worked All and War Machines, never as a diverging copy in either repository.
- Changes to shared behaviour MUST be made in radio-kit, released with a version, and adopted by
  consumers deliberately. A consumer MUST NOT patch kit behaviour locally.
- Product-specific logic (rules engine, contests, UI) stays in this repository.

### VII. Security and Privacy Minimisation

- Access keys MUST be server-generated with at least 128 bits of entropy, shown once, and stored
  only as a one-way verifier. Session tokens MUST live only in `Secure`, `HttpOnly`, `SameSite`
  cookies and be stored only as hashes.
- Deleting or resetting a credential MUST NOT reopen an existing callsign for arbitrary claim.
  Recovery requires organiser approval and one-time issuance.
- All state-changing requests MUST pass CSRF/origin checks; all inputs MUST be validated with
  bounded sizes; all SQL MUST be parameterised; responses MUST carry security headers and a CSP.
- Membership lists MUST store callsigns (and optional group) only — never names, emails, or
  addresses. Never store full uploaded ADIF files. Never log keys, tokens, cookies, or verifiers.

### VIII. Test-First Engine, Proven Against History

- Rules-engine behaviour (every predicate, entity kind, dedupe dimension, aggregation, bonus,
  leaderboard filter, tie-break, and award policy) MUST be specified by failing tests before
  implementation.
- Every historical SDARC Worked All scheme (2015 onwards) MUST exist as a committed rules document that
  validates and scores a fixture log to golden results. A rules-engine change that breaks a
  historical scheme without a version bump is a critical defect.
- Each feature MUST be verified against its acceptance criteria with automated unit, integration
  (Workers runtime + D1), and end-to-end (browser) tests as applicable. Code existing is not
  evidence of completion. `npm test`, typecheck, lint, and production build MUST pass on every
  commit to `main`.

### IX. Accessible, Responsive, On-Brand

- Every view MUST work on desktop, tablet, and mobile widths, be fully keyboard operable, meet
  WCAG 2.2 AA contrast, have visible focus, label all controls, and never convey state by colour
  alone (worked/needed states carry text or symbols).
- The visual identity is a clean **blue and white** theme defined once as design tokens
  (`apps/web/src/theme.css`). Components use tokens, never literal colours. Fonts and map data are
  bundled with compatible licences; no third-party tile, font, or analytics service. The one
  exception is Cloudflare Web Analytics, which already hosts the installation: it MUST be off
  unless the installation sets its site token, MUST use no cookies or browser storage, and MUST be
  described on the site's privacy page (ADR-0044).

## Engineering Constraints

- **Language**: TypeScript (strict) for engine, Worker, frontend, and tooling.
- **Dependencies**: minimal; each runtime dependency requires justification in the relevant plan.
  No paid SaaS, external database, or third-party identity provider.
- **Data**: D1 schema changes only through numbered, forward-only, version-controlled
  migrations with documented rollback. Reference data (country file, lists) is versioned and
  committed or organiser-managed with provenance.
- **API**: versioned under `/api/v1/` with typed contracts and stable error codes.
- **Observability**: structured JSON logs with request IDs; no secrets or personal tokens.
- **Licence**: PolyForm Noncommercial 1.0.0, source public, no commercial use (ADR-0045); bundled third-party data and fonts must carry compatible licences.

## Development Workflow and Quality Gates

- Work follows GitHub Spec Kit: constitution → specify → clarify → plan → checklist → tasks →
  analyze → implement → converge. Spec Kit artifacts in `specs/` MUST reflect the actual
  implementation and be updated with behaviour changes.
- Significant design decisions are recorded as ADRs in `docs/decisions/`. A changed decision is
  recorded in a new ADR that supersedes the old one; history is never silently rewritten.
- Requirements carry stable IDs; `docs/TRACEABILITY.md` maps requirements to tests.
- Changes to migrations, infrastructure scripts, or CI workflows require review and a documented
  rollback path.
- No deployment to a production Cloudflare account, no new public repository, and no paid
  resource provisioning without the account owner's explicit authorisation.

## Governance

This constitution supersedes other project practices. Amendments require a pull request that
updates this file, states the semantic version bump (MAJOR: principle removal or redefinition;
MINOR: new principle or material expansion; PATCH: clarification), and updates affected Spec Kit
artifacts and ADRs. Every review and every `/speckit-analyze` run checks compliance; constitution
conflicts are treated as critical findings.

**Version**: 1.4.0 | **Ratified**: 2026-12-01 | **Last Amended**: 2027-01-02

Amendment log: 1.4.0 (MINOR): the licence is PolyForm Noncommercial 1.0.0 (ADR-0045).
1.3.0 (MINOR): Principle IX allows Cloudflare Web Analytics, off unless an
installation sets its token and described on the privacy page (ADR-0044; owner request 2026-12-28,
in force when its pull request is merged).
1.2.0 (MINOR): Principle I allows one SQLite-backed Durable Object class for
background work, holding no data D1 does not, within recorded Free-plan limits and with the cron
as fallback (ADR-0041; in force from 2026-12-23, when the owner accepted ADR-0041 after its four
checks passed).
1.1.2 (PATCH): Principle III clarifies that unofficial awards, which change no
score, place or official award, may be chosen per contest outside the rules document (spec 026,
owner decision 2026-12-11).
1.1.1 (PATCH): Principle V clarifies "completed contests are immutable": a
completed contest's rules can't be amended and its published results are never altered; a
correction is a new audited results revision, keeping earlier ones (spec 007 analysis C1).
1.1.0 (MINOR): Principle V allows reference data, notably the AD1C country file
(`cty.dat`), to be updated during an open contest under a declared policy, with every applied
version recorded and results rebuilt (product decision D9; spec 002 clarification).
