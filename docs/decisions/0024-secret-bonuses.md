# ADR-0024: Secret bonuses: a fingerprint in the public rules, the rules in private, revealed when uploads close

**Status:** Accepted · **Date:** 2026-12-05 · **Spec:** 023 FR-005–FR-012, FR-016, FR-020 · **Research:** 023 R4–R7

## Context
Scrabble 2026 had secret double and triple bonus times, the same for everyone, fixed in advance
and changing every month. Worked All publishes every rule: the rules document is served and
rendered in about 15 places, and Constitution V freezes it by hash. Secret rules must score on the
server and stay out of every public response until they are revealed, yet still be bound to the
published contest so nobody can change them afterwards. Bingo's seed (ADR-0018) solved a similar
problem for one value.

## Decision
- **The public contest file** declares the secrets and holds no rule:

  ```
  secretBonuses: { multipliers: [2, 3], stack: false, commitments: [{ scope, fingerprint }] }
  ```

  - `scope` is a segment id, or `"*"` for the whole contest.
  - The fingerprint is
    `SHA-256("worked-all-secret-bonuses|<contest>|<scope>|<salt>|" + canonicalJson(rules))`.
  - The fingerprints are inside `rules_json`, so `rules_hash` freezes them at publish (FR-012).
  - Changing a secret changes the public file, so it can only happen through the audited
    `contest amend`. That records the old and new fingerprints and never the rules (FR-011).
- **The rules and the salt** live in a private `secret-bonuses@1` file under
  `data/private/contests/`, which is gitignored.
  - **The salt**: 128 bits from a secure random source, made by the admin tooling when the rules
    are drawn or sealed, so the fingerprint can't be brute-forced from the small, public pool.
  - **Registering a contest** (`contest draft` or `contest amend` with `--secrets`) checks every
    fingerprint and stores the scopes in `contest_secrets` (migration 0011), in the same batch as
    the contest row and after it.
  - **The table's guard**: two triggers refuse a row whose fingerprint isn't committed in the
    contest's current `rules_json`.
- **Scoring**: the Worker compiles `withSecrets(contest, scopes)` in `compiledFrom`, the single
  path every server scoring route uses.
  - **What a secret hit stores**: the neutral label "Secret bonus ×N" and a `secretRef`
    (`<scope>#<index>`). Stored score rows and backups never hold a rule's text.
  - **Scores show bonuses live**, as in 2026 (owner decision Q1).
- **The reveal**: a scope is revealed when `now ≥` its segment's `uploadsCloseAt`, otherwise the
  contest's.
  - **When**: with Scrabble's single close, every scope is revealed together when the contest
    ends (owner decision Q2).
  - **What changes**: the rules route then includes the salt and rules, and explanations name the
    rule.
  - **Caching**: cache versions carry the count of revealed scopes, as Bingo's do.
  - **Checking**: a verifier page and `contest secrets --verify` recompute every fingerprint.
- **Reproducibility (Constitution IV and V):** a contest's stored secret scopes are part of its
  frozen rules, bound by the fingerprints inside the hashed `rules_json`.
  - **The inputs**: results are reproducible from QSOs, `rules_json`, secrets and reference data.
  - **Backups**: the owner's encrypted backup carries `contest_secrets`.
  - **Scoring paths**: every server path compiles through `compiledFrom`, so none scores without
    the secrets.
- **Browser-side scoring** (the upload preview and the playground) never sees the installation's
  secrets.
  - **Upload preview**: it says "secret bonuses may add to these scores".
  - **Playground**: it accepts a separately pasted secrets file, checks it against the
    fingerprints, and scores with it.

## Alternatives rejected
- **The site generates the salt at publish, as for Bingo's seed.** Either `rules_json` would change
  at publish (so the reviewed draft's hash wouldn't be the published one), or the fingerprint would
  sit outside `rules_hash` and need its own amendment path. The organiser knows the rules either
  way (the 2026 rules were set in advance by the organiser too). The fingerprint is what stops
  later changes, and it is frozen at publish whoever made the salt.
- **Secret rules inline in `rules_json`, redacted on every read.** There are too many readers, and
  one missed redaction leaks everything.
- **Encrypting the rules in the public file.** A key has to be managed, and it adds nothing over a
  private table.
- **Hiding the bonuses from scores until the reveal.** The owner chose live scores, as in 2026
  (Q1). Inferring a window from a score is part of the game.

## Consequences
- **Migration 0011** adds `contest_secrets` with its two triggers. The triggers can't recompute a
  hash, so a direct SQL edit of a salt or rule that keeps the fingerprint is caught by
  `contest secrets --verify` and `admin status`.
- **Publishing** a contest with empty or unstored commitments is refused (`SECRETS_MISSING`).
- **A test** fails if git tracks a secrets file outside synthetic fixtures.
