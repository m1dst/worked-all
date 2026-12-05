---
description: "Task list for 023 Scrabble callsign scoring and secret bonuses"
---

# Tasks: Scrabble callsign scoring and secret bonuses

**Input**: Design documents from `specs/023-scrabble-callsign-scoring/`
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED and written first (Constitution VIII). Each implementation task names the test
task it turns green.
- **Golden expectations** (`expected.json`, `rules.expected.md`) are worked out by hand, never
  generated from engine output (002's golden rule).
- **The 2026 oracle** is a line-by-line port of m1dst/SdarcFunctions at commit
  `ebfab189c68d9d37cb5b77a36ead1fb53a67fda5` (`ScrabbleBonusCalculator.cs`, `AdifLogImporter.cs`
  lines 344–373 and 639–686). It never imports the engine.

**Paths**: relative to the Worked All repository root. The club website
(`L:\Projects\Radio\SDARC\website`) is read only.

**Before starting**: feature 022 (rules reference and docs generation) is uncommitted and changes
`scripts/gen-schema.ts`, `packages/rules-engine/src/schema/*` and `docs/rules-reference.md`. Commit
or finish 022 first. T004 and T068 build on its generator. Set `.specify/feature.json` back to
022 while working on it.

**Never**:
- serve, log or back up publicly an unrevealed salt, rule, rule label, description or draw seed;
- commit a secrets file or anything under `data/private/`;
- put real entrants' calls or logs in fixtures;
- change an existing preset's results or rules text;
- weaken the "every preset validates with no warnings" test.

**Story order**: Setup → Foundation → US1 (letter values) → US4a (scrabble-2026: proof of US1) →
US2 (secret bonuses) → US3 (pool and draw) → US4b (template) → US5 (tiles) → Polish.

## Format: `[ID] [P?] [Story] Description`

---

## Phase 1: Setup

- [X] T001 Write ADRs in `docs/decisions/`, each with Status Accepted and Spec 023, and with Context, Decision, Alternatives rejected and Consequences sections:
  - `0023-letter-value-points.md` (research R2, R3, including the earliest-wins slot reasoning);
  - `0024-secret-bonuses.md` (R4–R7: the fingerprint in `rules_json`, the private secrets file, `contest_secrets` and its triggers, neutral labels plus `secretRef`, reveal at the scope's upload close, organiser-tooling salts and why). It must state explicitly that, for Constitution IV and V, a contest's stored secret scopes are part of its frozen rules, bound by the fingerprints inside the hashed `rules_json`. Results are therefore reproducible from QSOs, `rules_json`, secrets and reference data. The owner backup carries the secrets (T033), and every server scoring path compiles through `compiledFrom` (T030);
  - `0025-bonus-pool-and-draw.md` (R8, R9).

  Add them to the ADR index if `docs/decisions/README.md` has one.
- [X] T002 Run `packages/rules-engine/test/golden/presets.test.ts`, `packages/rules-engine/test/property/*.test.ts` and `apps/worker/test/scoring/` unchanged. They must be green before any behaviour changes. Record the run here. **Baseline 2026-12-05 at 40d9c70**: rules-engine 45 files and 485 tests passed; worker scoring 5 files and 19 tests passed.

---

## Phase 2: Foundational (blocks every story)

- [X] T003 [P] Write `packages/rules-engine/test/unit/schema-023.test.ts`:
  - `CONTEST_SCHEMA` stays `worked-all/contest@1`.
  - The generated JSON Schema accepts `points.value` `{fn:"letterValues"}` (also in `period.segments[].rules.points`), top-level `secretBonuses` and `leaderboards[].callsignTiles`.
  - `secretBonuses.multipliers` is "1–4 distinct whole numbers 2–10".
  - `commitments` is "0–24 entries", with `scope` 1–48 characters and `fingerprint` "64 lower-case hex characters".
  - Every preset still validates with no warnings.
  - `ENGINE_VERSION` is `0.9.0`.

  Then extend `packages/rules-engine/src/schema/{types,spec,spec-docs,json-schema}.ts` and `packages/rules-engine/src/version.ts`. The 0.9.0 changelog line lists letterValues, secretBonuses/withSecrets, `Credit.secretRef`, `dayFromMonthEnd`, `callsignTiles` and the bonus pool (ADR-0023–0025). Done when T003 is green.
- [X] T004 [P] Write cases in `packages/rules-engine/test/unit/enrich.test.ts` for `dayFromMonthEnd`:
  - 2026-02-28 → 1;
  - 2028-02-28 → 2;
  - 2028-02-29 → 1;
  - 2026-12-31T23:59Z → 1;
  - 2026-12-01 → 31.

  In `rules-text.test.ts`: `{dayFromMonthEnd:{eq:1}}` → "the last day of the month"; `eq 3` → "3 days before the end of the month".

  Then add the field (number, group `time`) in `packages/rules-engine/src/registry/fields.ts` with its rules-text wording, and make `test/unit/registry-coverage.test.ts` pass. Done when T004 is green.
- [X] T005 [P] Add `secretRef?: string` to `Credit` in `packages/rules-engine/src/types.ts`. Pass it through from `pointsOf` in `packages/rules-engine/src/score/map.ts`, next to `multiplierLabel`. A unit case in `test/unit/map.test.ts` shows it is absent for every existing preset fixture. No behaviour change.
- [X] T006 Write `migrations/0011_secret_bonuses.sql`, exactly as data-model §4:
  - `contest_secrets` with the columns `contest_id`, `scope`, `salt`, `rules_json` and `fingerprint`, as in data-model §4, plus `stored_at INTEGER NOT NULL` and `PRIMARY KEY (contest_id, scope)`.
  - **CHECK constraints**:
    - scope: `length(scope) BETWEEN 1 AND 48`;
    - salt: `length(salt) = 32 AND salt NOT GLOB '*[^0-9a-f]*'`;
    - rules_json: `json_valid(rules_json) AND json_type(rules_json) = 'array' AND length(rules_json) <= 32768`;
    - fingerprint: `length(fingerprint) = 64 AND fingerprint NOT GLOB '*[^0-9a-f]*'`.
  - **Triggers**: `contest_secrets_committed_insert` and `contest_secrets_committed_update`, exactly as data-model §4. Each raises "a secret scope must match a fingerprint committed in its contest" unless `(scope, fingerprint)` appears in the contest's `rules_json` `$.secretBonuses.commitments`.
  - **Header**: the forward-only rollback note in the same wording as `0007_bingo.sql`.

  Make `npm run check:migrations` and `npm run check:rollback-note` pass, and add the table to the schema test in `apps/worker/test/` that lists the tables.

**Checkpoint**: the schema accepts the new settings, existing behaviour is unchanged, and the table exists.

---

## Phase 3: User Story 1 - Score callsigns by their letters (Priority: P1) 🎯 MVP

**Goal**: A credit's points can be the letter value of `call` or `baseCall` from a table in the contest file.

**Independent test**: Score a synthetic contest with letter values and compare each contact's value, the monthly best and the overall sum with hand-computed numbers.

- [X] T007 [P] [US1] Write `packages/rules-engine/test/unit/letter-values.test.ts`, covering `letterValue(call, lv)` and validation:
  - **Default table** (data-model §1.1): `K1ABC` → 13, with parts K5 1·1 A1 B3 C3. `G4ABC/P` with `of:"call"` → value(G4ABC) + 3. With `of:"baseCall"`, `G4ABC/P` → value(G4ABC).
  - **Normalisation**: lower case is normalised (the field is normalised).
  - **Digits**: `digits:"face"` scores `9` as 9. `digits:"table"` with `{"9":2}` scores 2, and an absent digit scores 0.
  - **Partial tables**: with `partial:true` an absent letter scores 0.
  - **Refusals**, each with its JSON path:
    - `LETTER_VALUES_INCOMPLETE` names the missing letters;
    - `LETTER_VALUES_BAD_KEY` for `"AB"` or `"/"`;
    - `LETTER_VALUES_BAD_VALUE` for `-1`, `1.5` or `101`;
    - `LETTER_VALUES_DIGIT_CONFLICT` for a digit key with `digits:"face"`;
    - `LETTER_VALUES_FIELD` for `of:"grid"`.
- [X] T008 [US1] Implement `packages/rules-engine/src/points/letter-values.ts`: `letterValue` and the table checks. Wire the checks into the validator under the codes above, and export from `src/index.ts`. Done when T007 is green.
- [X] T009 [US1] Extend `pointsOf` in `packages/rules-engine/src/compile/compile.ts` for `fn:"letterValues"`. Call `need(of)` instead of `need('distanceKm')`. A missing field gives `{points:0}`. Add cases to `test/unit/map.test.ts`: a letter-value contest with ×2/×3 public multipliers and `stack:false` scores 13 / 26 / 39, and a contact matching both multipliers is ×3, not ×6.
- [X] T010 [P] [US1] Write `packages/rules-engine/test/unit/rules-text-023.test.ts` for letter values:
  - The page says "Each contact scores the letters of the worked callsign, like a Scrabble word:".
  - Values are grouped ascending by value, letters A–Z within each group ("1 point: A, E, I, L, N, O, R, S, T, U").
  - Then "Digits score their face value; any other character scores nothing." (or the table wording for `digits:"table"`).
  - A worked example for `K1ABC`: "K1ABC = 5 + 1 + 1 + 3 + 3 = 13 points".
  - `baseCall` says "the base callsign (without /P, /M or a prefix)".

  Then implement it in `packages/rules-engine/src/rules-text/render.ts` (`pointsText` and a new value-table block). Done when T010 is green.
- [X] T011 [P] [US1] Write cases in `packages/rules-engine/test/unit/explain.test.ts`:
  - `"K1ABC: K 5 + 1 1 + A 1 + B 3 + C 3 = 13"`;
  - with a public multiplier, `"… = 13 × 3 (Friday tea time) = 39"`;
  - characters scoring 0 are listed as "not scored" (`/`).

  Then implement it in `packages/rules-engine/src/explain/explain.ts`. Done when T011 is green.
- [X] T012 [US1] Write `packages/rules-engine/test/unit/scrabble-shape.test.ts` to pin research R3 on a two-month synthetic contest with letter values:
  - **Monthly best**: `aggregate {kind:"best", per:["segment"], take:1}` gives each month's single best credit.
  - **Year board**: the board with `aggregate {kind:"segments", combine:"sum"}` adds the months.
  - **Earliest-wins trap**: with `countOncePer ["entity","date","hour","minute","band","mode"]`, an early unbonused contact and a later tripled contact with the same call in one month give the tripled value. The same case with `countOncePer ["entity","segment"]` gives the earlier, unbonused one, which documents the trap.
  - **Ties**: `ranking.tieBreak ["score:desc"]` gives equal scores the same place.
  - **Tied month best** (spec edge case): two credits with the same value in a month. The month's score is that value once, and the kept credit (named by the explanation) is the **earlier** one. The result is the same whatever the upload order, checked with both orders.

  If any of these fails, fix the engine generically in `src/score/` with a test, and record it in ADR-0023.
- [X] T013 [US1] Add the validator warning `MULTIPLIER_FIELD_OUTSIDE_SLOT`. It fires for a contest whose (segment's) aggregate is `best` when a multiplier condition (public, or secret via `checkSecrets` later in T024) uses a field not in that rules' `countOncePer`. The message explains the earliest-wins risk. Test in `packages/rules-engine/test/unit/validate-023.test.ts`: a field in the slot gives no warning, `weekday` outside a `["entity","segment"]` slot gives a warning, and every existing preset gives no warning.
- [X] T014 [P] [US1] Write a test in `apps/web/src/public/rules-view.test.tsx` (or the existing rules-view test file) that the letter-value table renders as an accessible list, grouped by value, with the example. Adjust `apps/web/src/public/rules-view.tsx` only if the new RulesView blocks need markup.

**Checkpoint**: a Scrabble contest with public bonuses can be validated, scored, explained and shown (US1 is deliverable).

---

## Phase 4: User Story 4a - scrabble-2026, the real game (Priority: P2; the proof of US1)

**Goal**: `scrabble-2026` reproduces the 2026 game exactly.

**Independent test**: the minute sweep, the callsign corpus and the golden fixture all match the 2026 behaviour.

- [X] T015 [P] [US4] Write the test-only oracle `packages/rules-engine/test/helpers/scrabble-2026-oracle.ts`. It is a line-by-line port of the C# at commit `ebfab189…`:
  - `isTripleBonus(utc: Date)`, `isDoubleBonus(utc)`, `applyMonthlyBonus(utc, base)` (triple first);
  - `scrabbleScore(call)`, using the letter switch, `char.IsLetter` limited to A–Z with other letters scoring 0, and digits `c - '0'`.

  Each branch gets a comment with the C# line it transcribes. It must not import from `src/`.
- [X] T016 [US4] Write `contests/presets/scrabble-2026.json`:
  - **Contest**: `id` `scrabble-2026`, title "Scrabble 2026", tagline as on the club page.
  - **Period**: `2026-01-01T00:00:00Z` to `2026-12-01T00:00:00Z`, `uploadsCloseAt` `2026-12-01T00:00:00Z`.
  - **Entry**: members and invited clubs, as `wae-2027` does.
  - **Contacts**: any band and mode, with RF at the entrant's end as `wae-2027` does.
  - **Counting**: `entity.of:"call"` (label "callsign"),
    `countOncePer ["entity","date","hour","minute","band","mode"]`,
    `aggregate {kind:"best", per:["segment"], take:1}`.
  - **Segments**: 11 segments `jan`…`nov`, with titles "January"… Each has
    `rules.points = { value: <letterValues on call, default table, digits face>, multipliers: [×3 rule, ×2 rule] }`
    and `stack` unset (largest only).
  - **Boards and ranking**: `leaderboards`: `year` (`segments`/`sum`) plus one board per month. `ranking.tieBreak ["score:desc"]`.

  **The rules**, with labels taken from the C# comments. ×3 first in each month:

  | Month | ×3 | ×2 |
  |---|---|---|
  | jan | `weekday Friday ∧ hour 17` | `hour 9 ∧ minute 0` |
  | feb | `day 28` | `day 14` |
  | mar | `weekday Monday ∧ nthWeekdayOfMonth 1` | `hour 13 ∧ minute 37` |
  | apr | `day 15` | `weekday Sunday ∧ nthWeekdayOfMonth 1` |
  | may | `minute mod [13,0]` | `minute in [3,7,11]` |
  | jun | `hour 12 ∧ minute 0` | `day 21` |
  | jul | `day 4` | `hour 7 ∧ minute 7` |
  | aug | `hour 8 ∧ minute 8` | `hour 22 ∧ minute 22` |
  | sep | `day 13 ∧ weekday Friday` | `weekday Monday ∧ hour 0 ∧ minute 0` |
  | oct | `hour 0 ∧ minute 0` | `day 31` |
  | nov | `day 30` | `weekday Thursday ∧ hour 11 ∧ minute 11` |

  Check the `mod` operand shape against `packages/rules-engine/src/registry/operators.ts`. It must validate with no warnings, and `MULTIPLIER_FIELD_OUTSIDE_SLOT` must stay silent: every field used is in the slot through date, hour and minute. If the validator can't see that `weekday`, `day` and `nthWeekdayOfMonth` derive from `date`, teach it that derivation (date-derived fields count as in the slot) with a T013 test case.
- [X] T017 [US4] Write `packages/rules-engine/test/golden/scrabble-2026-oracle.test.ts`:
  - **(a) Bonus sweep**: for every minute from 2026-01-01T00:00Z (inclusive) to 2026-12-01T00:00Z (exclusive), the compiled preset's multiplier for a synthetic contact equals the oracle's. Assert `480960` minutes checked and 0 differences.
  - **(b) Callsign corpus**: generate ≥1,000 synthetic calls deterministically, covering:
    - 1×1 to 2×3 calls in every ITU prefix style;
    - `/P`, `/M`, `/MM`, `/QRP`, `F/`, `EA8/`;
    - digit-led calls (`4X1AB`) and special-event style calls (`GB100XYZ`);
    - lower-case input.

    Each call's `letterValue` must equal `scrabbleScore`, with 0 differences.

  Done when T016 and T017 are green.
- [X] T018 [US4] Create `contests/presets/__fixtures__/scrabble-2026/`, with a `README.md` explaining every case, plus `entrants.json`, `log-G0TST.adi`, `log-G4AND.adi`, `log-M0KYB.adi` (synthetic entrants used by other fixtures) and synthetic worked calls only. The logs must cover:
  - a plain contact;
  - a ×2 and a ×3;
  - a contact matching both (×3 wins, for example 2026-10-31 00:00);
  - the R3 trap: the same call early unbonused and later tripled in one month;
  - `/P` scoring its P;
  - a month with no contacts;
  - a contact at exactly 2026-12-01T00:00Z (doesn't count);
  - two entrants tied on a month's best (joint place);
  - two entrants tied on the year.

  Work out `expected.json` (monthly bests, year sums, places) and `rules.expected.md` by hand, showing the arithmetic in the README. The existing `test/golden/presets.test.ts` then covers it. Done when it is green.
- [X] T019 [US4] Add a real-data check, skipped unless the private data is present:
  - **(a) Importer**: extend `scripts/real-data/import-scrabble.ts` with `--league <path>`. It copies the club site's published league table (`website/astro/src/data/scrabble-2026.json`: `[{callsign, month, score}]`, 147 rows, 21 callsigns) into `data/private/scrabble-2026/league.json`. The data stays private (history-archive decision).
  - **(b) Test**: in `packages/rules-engine/test/real-data/scrabble-2026.test.ts`, add a describe block that scores each private log with `contests/presets/scrabble-2026.json` and compares each entrant's monthly score with `league.json`.
    - Differences are counted under named reasons: callsigns radio-kit rejects, records rejected for an invalid mode, and contacts outside the period.
    - The block fails only on unexplained differences. It prints a per-month summary with no callsigns in failure messages beyond the entrant's own.
  - **(c) Results**: run it locally and record the summary (counts only) here.

  **Run 2026-12-05**: the engine matches the 2026 service on the same contacts for all 21 entrants and every month (0 differences). Of the 147 published league rows, 118 match the committed 2026 code run on the raw logs, and 29 don't (March 11, July 10, August 8; all published higher). Each of the 29 is explained by some contact being doubled (July also has some ×3 candidates).
  - **Not summer time**: shifting the export's times by an hour either way makes it worse (34–35).
  - **Not a code change**: the calculator has a single commit (2025-12-20).
  - **Likely cause**: the deployed function's March, July and August rules differed from the repository. That is a question for the owner; the preset reproduces the committed code.

**Checkpoint**: the historical game is proved by the minute sweep, the corpus, the golden fixture and, locally, the real data.

---

## Phase 5: User Story 2 - Secret bonuses, committed and revealed (Priority: P1)

**Goal**: Bonus rules that score on the server but stay hidden until their scope's uploads close, with a published fingerprint and a verifier.

**Independent test**: Publish with secrets. Sweep public surfaces: nothing found. Scores include bonuses and explanations say "secret bonus ×3". After the close, the rules are shown and the verifier is ✓.

### Engine

- [X] T020 [P] [US2] Write `packages/rules-engine/test/unit/secrets-file.test.ts`, covering `validateSecretsFile`:
  - **Shape** (data-model §2): `format` must be `"worked-all/secret-bonuses@1"`.
  - **Rules**: "1–10 per scope", `label` "1–80 characters", `description` "1–200", and `salt` "32 hex".
  - **Draw**: an optional `draw`.
  - **Refusals**: an unknown condition field or operator is refused with the usual codes and paths.

  Then implement `packages/rules-engine/src/secrets/file.ts`, add `secret-bonuses@1` to `scripts/gen-schema.ts` (output `contests/schema/secret-bonuses@1.schema.json`) and export. Done when T020 is green.
- [X] T021 [P] [US2] Write `packages/rules-engine/test/unit/secrets-fingerprint.test.ts`:
  - `secretFingerprint` equals a vector computed in the test with `node:crypto` `createHash('sha256')` over `worked-all-secret-bonuses|<contest>|<scope>|<salt>|` + the canonical JSON of the rules.
  - Changing any one rule field, the salt, the scope or the contest id changes it.
  - Reordering object keys doesn't change it (canonical JSON).

  Then implement `packages/rules-engine/src/secrets/fingerprint.ts` using radio-kit `sha256Hex` and the engine's `canonicalJson`. Done when T021 is green.
- [X] T022 [P] [US2] Write `packages/rules-engine/test/unit/with-secrets.test.ts`:
  - `withSecrets(c, [])` deep-equals `c`.
  - A segment scope appends to that segment's multipliers, copying contest points when the segment has none.
  - `"*"` appends to the contest points and every segment with its own points.
  - Output is deterministic.
  - Compiled credits for a secret hit have `multiplierLabel` `"Secret bonus ×3"` and `secretRef` `"jan#0"`.
  - With `stack:false`, a public ×3 and a secret ×3 resolve to the public label.
  - With `stack:true`, the label joins public labels and `"secret bonus ×2"`.

  Then implement `packages/rules-engine/src/secrets/merge.ts` and the tagging in `compile.ts`. Done when T022 is green.
- [X] T023 [P] [US2] Write cases in `packages/rules-engine/test/unit/secrets-reveal.test.ts`. `revealAt(contest, scope)` is `segment.uploadsCloseAt ?? period.uploadsCloseAt`, and `"*"` uses the period's. Implement it in `packages/rules-engine/src/secrets/reveal.ts`.
- [X] T024 [US2] Write `packages/rules-engine/test/unit/check-secrets.test.ts` for `checkSecrets(contest, file)`. Each refusal has a code:
  - `SECRETS_CONTEST_MISMATCH`;
  - `SECRETS_SCOPE_MISMATCH` (missing or extra scope);
  - `SECRETS_FINGERPRINT_MISMATCH` (names the scope);
  - `SECRET_TIMES_NOT_DECLARED` (`times` not in `secretBonuses.multipliers`);
  - `SECRET_SCOPE_UNKNOWN`;
  - `SECRET_STACK_CONFLICT`.

  Also: the `MULTIPLIER_FIELD_OUTSIDE_SLOT` warning from T013 applies to secret rules, and a rule matching every minute of its scope warns `SECRET_RULE_ALWAYS` (spec edge case).

  Then implement `packages/rules-engine/src/secrets/check.ts`. Done when T024 is green.
- [X] T025 [P] [US2] Extend `rules-text-023.test.ts`. A contest with `secretBonuses` and nothing revealed renders this paragraph (contracts/engine.md), word for word, with the date from `revealAt` and the fingerprints shortened to 4 characters plus "…" in a details list:
  > "This contest has secret bonuses. At certain times, contacts are worth ×2 or ×3 (only the largest applies). They are the same for everyone, fixed before the contest started, and revealed when uploads close on 1 December 2026."

  With `renderRules(c, { revealed })`, each revealed scope's rules are listed under its period as "×3, <label>: <description>".

  Then implement it in `render.ts`. Done when T025 is green.
- [X] T026 [P] [US2] Extend `explain.test.ts`. A credit with `secretRef` shows `"… = 13 × 3 (secret bonus) = 39"`, and `explain(…, { revealed })` shows the label and description for revealed scopes only. Then implement it in `explain.ts`.
- [X] T027 [US2] Extend `packages/rules-engine/test/property/partition.test.ts` (or add `secrets.property.test.ts`). With random secret rules from a small generator, scoring in random upload batches equals a full rebuild, and `withSecrets` plus compile is the same across runs.

### Worker

- [X] T028 [US2] Write `apps/worker/test/contests/secrets.test.ts`, then implement `apps/worker/src/contests/secrets.ts`. The module covers:
  - storing scopes with `checkSecrets` first;
  - loading by contest;
  - `revealedScopes(contest, now)`;
  - a `REVEALED_SECRETS_SQL` fragment, the count of scopes with `now ≥ revealAt`, for cache versions (the pattern of `REVEALED_SQL` in `apps/worker/src/http/routes/public.ts`);
  - a refusal to update a revealed scope (`SECRET_ALREADY_REVEALED`).

  The test also exercises the 0011 triggers with direct SQL:
  - inserting or updating a row with an uncommitted fingerprint aborts;
  - a batch that writes the `contests` row first, then the `contest_secrets` rows, succeeds;
  - the reverse order aborts.

  Done when T028 is green.
- [X] T029 [US2] In `apps/worker/test/contests/`, write draft, publish and amend tests, then change `apps/worker/src/contests/store.ts` and `apps/worker/src/contests/amend.ts`:
  - **Draft**: registering a draft with commitments requires the secrets payload, writes `contest_secrets` in the same batch as the contest row (the contest row first, so the 0011 triggers see the fingerprints), and is refused with `SECRETS_MISSING` without it.
  - **Publish**: refused when `commitments` is empty or any scope has no stored matching row (`SECRETS_MISSING`).
  - **Amend**: may replace unrevealed scopes, updating the `contests` row before the `contest_secrets` rows in its batch. The changelog summary reads "Secret bonuses for <scope> changed (fingerprint a01d… → 77e2…)". Amending a revealed scope is refused with `SECRET_ALREADY_REVEALED`. Results are rebuilt as for any amendment.
- [X] T030 [US2] Write `apps/worker/test/scoring/secrets-scoring.test.ts`, then change `apps/worker/src/scoring/contest-cache.ts` (`compiledFrom` loads secrets, compiles `withSecrets`, and the cache key gains the joined fingerprints) and `apps/worker/src/scoring/snapshot.ts` (one more statement in the existing `db.batch`, no extra round trip). The test checks:
  - an upload with a contact in a secret window stores a credit with `secretRef` and the neutral label;
  - the board shows the bonused score (Q1);
  - a rebuild gives identical rows;
  - the query count per upload stays within the 005 budget test.
- [X] T031 [US2] Write `apps/worker/test/public/secrets-public.test.ts`, then implement the routes:
  - **`GET /contests/:id/rules`** adds `secretBonuses: [{scope, fingerprint, revealsAt, revealed: null | {salt, rules:[{when,times,label,description}]}}]` (in `apps/worker/src/public/contest.ts`).
  - **`GET /contests/:id/secrets`** (new, `apps/worker/src/public/secrets.ts` plus a route in `apps/worker/src/http/routes/public.ts`) returns 404 `NOT_FOUND` without `secretBonuses`.
  - **Explanations** in `apps/worker/src/public/snapshot.ts` and the entrant routes carry `secret: {times, revealed:false}`, or `{times, revealed:true, label, description}` after the reveal.
  - **Cache versions**: every affected route's version appends the revealed-scope count, so the first request after the close rebuilds. Test this with a moved clock.
- [X] T032 [US2] Write `apps/worker/test/privacy-023.test.ts`, the SC-004 sweep:
  - **Setup**: seed a published contest with known, distinctive salt, labels and descriptions (for example `ZZSECRETLABEL`).
  - **Before the reveal**: request every public route the router exposes (enumerate as `privacy.test.ts` does) plus explanations and the public backup export. Assert none contains the salt, a label, a description or the draw seed.
  - **After moving the clock**: assert the rules route does contain them.
- [X] T033 [US2] Extend `scripts/admin/backup-bingo.node.test.ts` (or add `backup-secrets.node.test.ts`) and `scripts/admin/backup.ts`. `contest_secrets` is in the encrypted owner backup and restore, and never in any public or plain export. Restore keeps the rows.
- [X] T034 [P] [US2] Extend `scripts/admin/status.ts` and `status.test.ts`. For each contest with `secretBonuses` it lists each scope with stored ✓/✗, fingerprint match ✓/✗ and reveal time, and never the rules. The match is recomputed from the stored salt and rules with the same check as `contest secrets --verify` (T035), so a direct SQL edit the 0011 triggers can't see still shows ✗. `SECRETS_NOT_DRAWN` is shown for empty commitments. `admin contest check` (in `scripts/admin/contest.ts`) reports the same notice.

### Commands

- [X] T035 [US2] Write `scripts/admin/secrets.test.ts`, then implement `scripts/admin/secrets.ts`: `contest secrets <id> [--verify] [--show] [--contacts [--scope <id>]] [--env local|remote] [--json]`, registered in `scripts/admin/commands.ts` and `help.ts`.
  - **Before the reveal**: prints fingerprints and reveal times.
  - **`--show`**: also prints the stored rules (organisers).
  - **`--contacts`** (spec US2 scenario 6, FR-008): lists every stored credit with a `secretRef`, per scope. It shows entrant callsign, contact time (UTC), worked call, base value, multiplier and rule label. It reads the scores rows directly with organiser access, works before the reveal, and is never exposed by any HTTP route.
  - **`--verify`**: recomputes every stored scope's fingerprint against `rules_json` (exit 1 on mismatch).
  - **Logging**: nothing secret is written to logs.
- [X] T036 [US2] Add `--secrets <file>`, with tests in each command's `*.test.ts`:
  - to `contest draft`, `contest amend`, `contest preview` (scores with secrets and says so) and `contest rules` (with `--as-revealed`), in `scripts/admin/{contest,amend,preview}.ts`;
  - to `npm run contest -- validate` in `scripts/contest.ts` (runs `checkSecrets`).

  Paths git doesn't ignore (reuse `files.isPrivate` from `scripts/admin/files.ts`):
  - every admin command refuses a secrets path git doesn't ignore;
  - `npm run contest -- validate` warns `SECRETS_PATH_NOT_IGNORED` instead, since it only reads.

  Also test that a contest file with a rule-like key inside `secretBonuses` (for example `commitments[0].rules`) is refused by validation as an unknown property.
- [X] T037 [P] [US2] Extend `scripts/admin/no-private-files.node.test.ts`. It fails if git tracks any `*.secrets.json`, or any JSON containing `"format": "worked-all/secret-bonuses@1"`, outside `**/__fixtures__/**` and `packages/*/test/**`.

### Web

- [X] T038 [P] [US2] Extend the rules-view test, then `apps/web/src/public/rules-view.tsx`:
  - **Before the reveal**: the secret-bonus paragraph, with fingerprints in a details list and a link to the verifier.
  - **After the reveal**: each month's revealed rules.
  - **Data**: read from the `secretBonuses` field of the rules response.
- [X] T039 [US2] Write `apps/web/src/pages/secrets.test.tsx`, then implement `apps/web/src/pages/Secrets.tsx` as a lazy route `/contests/:id/secrets` in `apps/web/src/App.tsx`, modelled on `pages/Cards.tsx`.
  - **Per scope**: the fingerprint and either "Revealed when uploads close on …" or the rules and a "Check" button.
  - **Check**: recomputes the fingerprint in the browser with the engine's `secretFingerprint` and shows ✓ "matches the fingerprint published on <date>" or ✗ with words, never by colour alone.
  - **Links**: from the rules page and `apps/web/src/pages/Help.tsx`.
- [X] T040 [P] [US2] Extend the explanation display (entrant and my-contacts views: `apps/web/src/pages/Entrant.tsx`, `MyContacts.tsx`) and their tests. They show "×3 secret bonus" before the reveal, and the label and description after it.
- [X] T041 [P] [US2] Extend `apps/web/src/pages/upload.test.tsx` and the preview in `apps/web/src/pages/Upload.tsx` / `apps/web/src/upload/`. For a contest with `secretBonuses`, the preview shows "Secret bonuses may add to these scores. They're applied when your log is uploaded."
- [X] T042 [US2] Extend `apps/web/src/pages/playground.test.tsx`, then `apps/web/src/pages/Playground.tsx` and `apps/web/src/playground/`:
  - an optional second box labelled "Secret bonuses file (optional)";
  - when filled: `validateSecretsFile` plus `checkSecrets` shown per scope as ✓/✗ with words, and scoring with `withSecrets`, labelled "Using the pasted secret bonuses";
  - when empty: the upload-preview note.
- [X] T043 [US2] Write `tests/e2e/secret-bonuses.spec.ts`:
  1. Seed a synthetic contest with secrets (use `tests/e2e/helpers.ts`), upload a log and see the bonused score and "secret bonus".
  2. On the rules page, see the paragraph and verifier link. On the verifier, see "Revealed when uploads close".
  3. Advance the test clock past the close. See the revealed rules and the verifier ✓.
  4. In the playground, paste the contest and secrets file, see ✓, and see scoring applied.

**Checkpoint**: secret bonuses work end to end. US1 + US2 can run a Scrabble year with hand-written secrets.

---

## Phase 6: User Story 3 - Draw a different set of bonuses for each game (Priority: P2)

**Goal**: A versioned pool and a seeded, constrained draw, used from the command line.

**Independent test**: the same seed gives the same rules; another seed gives different rules; every rule occurs in its scope; there are no repeats.

- [X] T044 [P] [US3] Write `packages/rules-engine/test/unit/bonus-pool.test.ts`. The 12 kinds and their parameter ranges are as contracts/engine.md (pool table) says:
  - `fixedMinute` hh:mm from the curated list {00:00, 07:07, 08:08, 09:00, 11:11, 12:00, 12:34, 13:37, 17:00, 18:18, 20:20, 21:21, 22:22, 23:59};
  - `fixedMinuteOnWeekday`, `wholeHour` (hour 0–23) and `hourOnWeekday`;
  - `dayOfMonth` 1–31;
  - `nthWeekday` (n 1–4 × weekday), `lastDayOfMonth` and `friday13`;
  - `minuteSet` from {3,7,11}, {1,2,3}, {15,30,45}, {11,22,33,44,55} and the primes;
  - `minuteDivisible` n ∈ {7, 11, 13, 17};
  - `themedDate`: New Year's Day, Valentine's Day, Pi Day, the longest day (21 Jun), Halloween, Bonfire Night, Christmas Eve and Leap Day;
  - `bandOrMode`: 6m, 4m, 2m, 70cm, 160m and 60m, or CW or Data.

  For every template and sample parameter, the test checks:
  - `when(p)` validates as a condition;
  - `describe(p)` gives the expected sentence ("Thursdays at 11:11 UTC", "Friday the 13th, all day", "any minute divisible by 13 (:00, :13, :26, :39, :52)", "the last day of the month, all day");
  - `matches` agrees with the compiled condition on 2,000 random minutes;
  - `BONUS_POOL_VERSION === 1`.
- [X] T045 [US3] Implement `packages/rules-engine/src/bonuses/pool.ts` (`BONUS_POOL`, `BONUS_POOL_VERSION`) and export it. Done when T044 is green.
- [X] T046 [P] [US3] Write `packages/rules-engine/test/unit/bonus-draw.test.ts`:
  - **`coverage`**: "the 14th" in a 30-day month = 1/30; 13:37 = 1/1440; `bandOrMode` → `null`.
  - **`drawBonuses`**:
    - same contest, spec, seed and pool → deep-equal result;
    - a different seed → different;
    - each scope gets the spec's counts, largest `times` first;
    - no Friday the 13th in a month without one; no day 31 in a 30-day month; no 29 Feb in 2027;
    - no identical `when` within the contest;
    - no kind repeated within a scope, nor in consecutive scopes while alternatives exist;
    - no rule matching 0 minutes or every minute;
    - `exclude` honoured;
    - `only` with `keep` redraws one scope and leaves the others deep-equal;
    - a spec that can't be met throws `DrawError { code: 'POOL_EXHAUSTED', scope, reason }` and returns nothing.
  - **PRNG**: uses radio-kit `random` with the seed string `worked-all-bonus-draw|<id>|<poolVersion>|<seed>`.
- [X] T047 [US3] Implement `packages/rules-engine/src/bonuses/draw.ts` (`drawBonuses`, `coverage`, minute enumeration over the scope's UTC range) and export it. Done when T046 is green.
- [X] T048 [US3] Write `packages/rules-engine/test/property/bonus-draw.property.test.ts` (SC-005): 100 seeds over a synthetic 12-month contest with spec `3x1,2x1`. Every drawn rule matches ≥1 minute of its scope, there are 0 identical rules, and redrawing with each seed gives an identical result. It must run in under 10 s.
- [X] T049 [US3] Write `scripts/admin/bonuses.test.ts`, then implement `scripts/admin/bonuses.ts`, registered in `commands.ts`, `help.ts` and `dispatch.ts`:
  - **`pool [--json]`**: lists every template with id, kind, parameters, example description and typical coverage.
  - **`draw <contest file> --spec 3x1,2x1 [--seed] [--exclude] [--secrets <out>] [--dry-run]`**:
    - the default seed comes from `crypto.getRandomValues` and is printed;
    - fresh 32-hex salts are made per scope;
    - it writes the secrets file (default `data/private/contests/<id>.secrets.json`, refused if git doesn't ignore it, via `files.isPrivate`);
    - it writes the fingerprints into the contest file's `secretBonuses.commitments`;
    - its summary is kind, multiplier and coverage per scope, with no descriptions unless `--show`;
    - `--dry-run` writes nothing.
  - **`redraw … --scope <id>`**: keeps the other scopes and salts, and gives the redrawn scope a new salt.
  - **`seal`**: recomputes the fingerprints after hand edits, and refuses for a published contest (use `contest amend`).
  - **`show`**: prints the rules.

  The tests use a temp dir and a fake git-ignore check, and verify that the same seed redraws the same rules.

**Checkpoint**: an organiser can draw a year's secret bonuses in one command.

---

## Phase 7: User Story 4b - The template for future years (Priority: P2)

**Goal**: `scrabble-template` plus the documented workflow.

**Independent test**: Create a 2027 contest from the template, draw its bonuses, validate it with secrets and preview it, all following quickstart §2.

- [X] T050 [US4] Write `contests/presets/scrabble-template.json`. It is the same game as `scrabble-2026` (T016) dated 2027:
  - each month's `rules.points` has `letterValues` and no multipliers;
  - `secretBonuses: { multipliers: [2, 3], stack: false, commitments: [] }`;
  - one `uploadsCloseAt` for the contest (Q2), with no per-segment closes.

  It validates with no warnings, so the existing preset test passes (no fixture needed). `contest check` reports `SECRETS_NOT_DRAWN`.
- [X] T051 [US4] Write `scripts/admin/scrabble-workflow.test.ts`, an end-to-end test of the admin flow in a temp dir:
  1. `contest new --from scrabble-template --id scrabble-test --year 2027`;
  2. `bonuses draw --spec 3x1,2x1 --seed demo`;
  3. `npm run contest -- validate … --secrets …` is valid with fingerprints ✓;
  4. `contest rules` shows the secret paragraph and no rule text;
  5. `contest rules --secrets … --as-revealed` shows the rules;
  6. `contest preview --logs <fixture logs> --secrets …` scores the bonuses.

  If `contest new` would rename scopes, check `move-contest` keeps segment ids, so commitments stay valid. Fix it with a test if it doesn't.

---

## Phase 8: User Story 5 - Callsigns as Scrabble tiles (Priority: P3)

**Goal**: Optional letter tiles on boards.

**Independent test**: Tiles render with their values, a screen reader hears the callsign once, they work at 360 px and pass axe in both themes.

- [X] T052 [P] [US5] Engine: write a test in `validate-023.test.ts` for `TILES_NEED_LETTER_VALUES` (`callsignTiles:true` on a board whose points aren't `letterValues`), and implement it in the validator.
- [X] T053 [P] [US5] Worker: write a test in `apps/worker/test/public/boards-tiles.test.ts`, then make `apps/worker/src/public/boards.ts` add `tiles: { values, digits }` for boards with `callsignTiles`.
- [X] T054 [US5] Write `apps/web/src/frame/callsign-tiles.test.tsx`, then implement `apps/web/src/frame/CallsignTiles.tsx`:
  - **Tiles**: one per character, each with its value in the corner (0-value characters show no number) and `aria-hidden`.
  - **Text**: a visually hidden plain callsign, inside the existing QRZ link.
  - **Layout**: wraps at phone width.
  - **Styling**: token colours added to `apps/web/src/theme.css` (tile face and value) with styles in `apps/web/src/styles.css`. Light and dark contrast are checked in `apps/web/src/contrast.test.ts`.

  Use it in `apps/web/src/pages/Leaderboard.tsx` when the board has `tiles`. (`frame/League.tsx` draws only the legend and marks; callsigns are rendered by the leaderboard page.) Turn `callsignTiles` on in `scrabble-2026.json` and `scrabble-template.json`, then re-check T018's golden files (board JSON only; rules text unchanged).
- [X] T055 [US5] Write `tests/e2e/callsign-tiles.spec.ts`: tiles show values, the accessible name of the callsign link is the callsign once, there is no horizontal scroll at 360 px, and axe is clean in light and dark. Add the page to `tests/e2e/a11y-checklist.ts` / `tests/acceptance/a11y-checklist.spec.ts`.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T056 Run `npm run gen:schema` and commit the regenerated outputs:
  - `contests/schema/contest@1.schema.json`, `contests/schema/registry@1.json` and the new `contests/schema/secret-bonuses@1.schema.json`;
  - `apps/web/public/schema/` and `apps/web/public/llms.txt` (link the new schema);
  - `docs/rules-reference.md`, which gains letterValues, secretBonuses, callsignTiles and `dayFromMonthEnd`. The reference is generated from the contest format only. The secrets file is documented by its published JSON Schema (`/schema/secret-bonuses@1.schema.json`, linked from `llms.txt`) and by the agent guide's "Secret bonuses" section.

  `packages/rules-engine/test/unit/docs.test.ts` must stay green (the generated docs are in sync).
- [X] T057 [P] Edit `docs/rules-for-agents.md`:
  - **Recipe row**: "Callsign Scrabble: the worked callsign's letter values, best contact per month, secret time bonuses" → start from `scrabble-template`; key settings `points.value {fn:"letterValues"}`, `aggregate {kind:"best",per:["segment"],take:1}`, `countOncePer [entity,date,hour,minute,band,mode]`, `secretBonuses`.
  - **New section "Secret bonuses"**: draw, validate with `--secrets`, never commit the secrets file, the reveal at upload close, and amending before the reveal.
- [X] T058 [P] Update `apps/web/src/pages/Help.tsx`: a short "Secret bonuses" entry (what they are, when they're revealed, how to check the fingerprint) linking to the verifier pattern.
- [X] T059 [P] Update `docs/TRACEABILITY.md`: map FR-001–FR-022 and SC-001–SC-007 to the tests above.
- [X] T060 Run [quickstart.md](quickstart.md) §1–§5 in full. Record in `checklists/requirements.md`:
  - SC-003, the time taken for §2 (target under 15 minutes);
  - the T019 real-data summary.

  Delete the quickstart's test files in `data/private/contests/`.

  **Run 2026-12-05**: §2 through the real CLI took 10 s of commands. `contest new` from the template, `bonuses draw --seed demo` (11 periods, one ×3 and one ×2 each), the same seed redrawing the same rules, and `validate --secrets` with every fingerprint matching. §1 and §3 to §5 are covered by the automated suites listed in TRACEABILITY.md, including both e2e specs on desktop and phone. SC-003: met (well under 15 minutes). SC-007: the rules page's table and worked example let K1ABC (13), QZ1X (29), G4ABC/P (16) and W1AW (10) be worked out by hand, matching the fixture README. The test files were deleted.
- [X] T061 Run the full gate: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run bench` (the upload bench is unchanged within noise) and the a11y checklist (019). Every historical preset's golden results must be unchanged (SC-006).

  **Run 2026-12-05**:
  - `npm test`: 258 files and 1,970 tests passed; 1 skipped, the private real-data file, which skips without the local data and passed with it in T019.
  - Typecheck and lint are clean.
  - `npm run build` passes, including the bundle check and the Worker dry-run.
  - `npm run bench`: every budget met when run alone (4 of 4). "map 500 QSOs × 3 contests < 4 ms" missed twice only while the a11y sweep's server and browsers ran at the same time. The only per-contact change is one field on the multiplier record.
  - Every historical preset's golden results are unchanged.

  **Rerun after the rebase onto 024 (2026-12-05)**:
  - `npm test`: 264 files and 2,004 tests passed; 1 skipped.
  - Typecheck, lint and build are clean.
  - The a11y checklist passed on a quiet machine: 15 passed, 7 skipped as designed.
  - `npm run bench`: on a quiet machine, "map 500 QSOs" and the members-sync plan each miss now and then. They miss just as often on `main` (1 of 3 runs on the branch, 2 of 3 on `main`), so this is noise on this machine, not something 023 changed.
- [X] T062 Mark the spec's status as Implemented in `specs/023-scrabble-callsign-scoring/spec.md`, tick this file, and run `/speckit-converge` to check nothing is left. Remind the owner that deploying is their decision (`main` auto-deploys).

---

## Dependencies & Execution Order

- **Setup (T001–T002)** → **Foundation (T003–T006)** block everything.
- **US1 (T007–T014)** needs the Foundation. It is the MVP.
- **US4a (T015–T019)** needs US1 (T008–T012). T015 can start with US1.
- **US2 (T020–T043)**:
  - engine T020–T027 needs only the Foundation and can run alongside US1;
  - Worker T028–T034 needs T006 and T020–T024;
  - commands T035–T037 need T028–T029;
  - web T038–T043 needs T031.
- **US3 (T044–T049)**: engine T044–T048 needs only the Foundation (T004 for `lastDayOfMonth`). T049 needs T021 (fingerprints) and T036 (private paths).
- **US4b (T050–T051)** needs US1, US2 (T036) and US3 (T049).
- **US5 (T052–T055)** needs US1. T054's preset edit comes after T018 and T050.
- **Polish (T056–T062)** comes after all chosen stories. T056 needs 022's generator to be committed.

## Parallel Examples

- **After the Foundation**: T007, T010, T011, T015, T020, T021, T022, T023, T044 and T046 are separate test files and can be written in parallel.
- **US2 web**: T038, T040 and T041 touch different files.
- **US5**: T052 and T053 can run in parallel, before T054.
- **Polish**: T057, T058 and T059 can run in parallel.

## Implementation Strategy

1. **MVP (US1 + US4a)**: Scrabble with **public** bonuses, proved against 2026. The club could
   already run a 2027 game with announced bonuses.
2. **US2**: secret bonuses with hand-written rules, which is enough to run the 2027 game as in 2026.
3. **US3 + US4b**: the drawn bonuses and the template, so every game is different without hand
   work.
4. **US5**: tiles, a nicety.
5. **Polish**: docs and the gate.

Stop and validate at each checkpoint. Commit per task or small group with the repo's
conventional-commit style (`feat(023): …`, `test(023): …`). There is no push, merge or deploy
without the owner's go-ahead.
