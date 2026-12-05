# Data model: Scrabble callsign scoring and secret bonuses (023)

## 1. Contest file (`contest@1`, additive)

### 1.1 `points.value` gains `letterValues` (FR-001–FR-004, research R2)

```json
{
  "fn": "letterValues",
  "of": "call",
  "values": { "A": 1, "B": 3, "C": 3, "D": 2, "E": 1, "F": 4, "G": 2, "H": 4, "I": 1, "J": 8,
              "K": 5, "L": 1, "M": 3, "N": 1, "O": 1, "P": 3, "Q": 10, "R": 1, "S": 1, "T": 1,
              "U": 1, "V": 4, "W": 4, "X": 8, "Y": 4, "Z": 10 },
  "digits": "face",
  "partial": false
}
```

| Setting | Type | Rule |
|---|---|---|
| `fn` | `"letterValues"` | required |
| `of` | `"call"` \| `"baseCall"` | required. The field whose characters are scored. |
| `values` | object | required. Keys are single characters `A`–`Z` or `0`–`9`; values are whole numbers 0–100. |
| `digits` | `"face"` \| `"table"` | default `"face"`. With `"face"`, digits in `values` are refused (`LETTER_VALUES_DIGIT_CONFLICT`). |
| `partial` | boolean | default `false`. With `false`, all 26 letters must be present (`LETTER_VALUES_INCOMPLETE`, naming the missing letters). |

**Scoring**: the sum over the field's characters. Each letter scores `values[c]` (0 if absent and
`partial`). Each digit scores its face value (with `"face"`) or `values[c] ?? 0` (with `"table"`).
Any other character scores 0. A missing field gives 0 points.

**Refusal codes** (with JSON paths): `LETTER_VALUES_BAD_KEY`, `LETTER_VALUES_BAD_VALUE`,
`LETTER_VALUES_INCOMPLETE`, `LETTER_VALUES_DIGIT_CONFLICT`, `LETTER_VALUES_FIELD` (`of` not
`call`/`baseCall`).

### 1.2 Top-level `secretBonuses` (FR-005–FR-012, research R4)

```json
"secretBonuses": {
  "multipliers": [2, 3],
  "stack": false,
  "commitments": [
    { "scope": "jan", "fingerprint": "3f9c…64 hex" },
    { "scope": "feb", "fingerprint": "a01d…" }
  ]
}
```

| Setting | Rule |
|---|---|
| `multipliers` | 1–4 distinct whole numbers 2–10, shown publicly ("×2 or ×3"). Every secret rule's `times` must be one of them. |
| `stack` | default `false`: only the largest of all multipliers (public and secret) applies to a contact. With `true`, they multiply. It is the same switch as `points.stack`. A contest using `secretBonuses` must not set `points.stack` to a different value (`SECRET_STACK_CONFLICT`). |
| `commitments[]` | 0–24 entries. An empty list validates cleanly (so the template preset passes the no-warnings preset test). `admin contest check` reports the notice `SECRETS_NOT_DRAWN`, and `contest publish` refuses it (`SECRETS_MISSING`). `scope` is a segment id, or `"*"` for the whole contest. Each scope appears at most once. `fingerprint` is 64 lower-case hex characters. |

**Checks**:
- An unknown segment id is refused (`SECRET_SCOPE_UNKNOWN`).
- `"*"` alongside segment scopes is allowed.
- A contest whose aggregate is `best` gets a warning (`MULTIPLIER_FIELD_OUTSIDE_SLOT`) when a secret
  rule (checked with the secrets file) or a public multiplier uses a field outside `countOncePer`
  (research R3).

**Derived reveal time per scope**: `revealAt = segment.uploadsCloseAt ?? period.uploadsCloseAt`.
The scope `"*"` uses `period.uploadsCloseAt`.

### 1.3 New time field `dayFromMonthEnd` (research R9)

A number: 1 on the last day of the contact's UTC month, 2 on the day before, and so on. It sits in
the `time` group of the vocabulary (`registry@1.json`).

### 1.4 `leaderboards[].callsignTiles` (FR-021, research R11)

A boolean, default `false`. It is allowed only when the board's points (its segment's or the
contest's) use `letterValues` (`TILES_NEED_LETTER_VALUES`).

## 2. Secrets file (`secret-bonuses@1`, new, private)

It normally lives in `data/private/contests/<contest-id>.secrets.json`, which is gitignored. It has its own
JSON Schema, `contests/schema/secret-bonuses@1.schema.json`.

```json
{
  "$schema": "/schema/secret-bonuses@1.schema.json",
  "format": "worked-all/secret-bonuses@1",
  "contest": "scrabble-2027",
  "draw": { "poolVersion": 1, "seed": "c41e…", "spec": [{ "times": 3, "count": 1 }, { "times": 2, "count": 1 }] },
  "scopes": [
    {
      "scope": "jan",
      "salt": "9b1f…32 hex",
      "rules": [
        { "when": { "all": [{ "weekday": { "eq": "Friday" } }, { "hour": { "eq": 17 } }] },
          "times": 3, "label": "Friday tea time",
          "description": "Fridays from 17:00 to 17:59 UTC", "template": "hourOnWeekday" },
        { "when": { "all": [{ "hour": { "eq": 9 } }, { "minute": { "eq": 0 } }] },
          "times": 2, "label": "Nine o'clock",
          "description": "09:00 UTC, every day", "template": "fixedMinute" }
      ]
    }
  ]
}
```

- **`rules[]`**: 1–10 per scope. `when` uses the closed condition vocabulary. `times` must be in
  `secretBonuses.multipliers`. `label` is 1–80 characters; `description` is 1–200. `template` is
  optional (absent for hand-written rules).
- **`draw`**: optional. It records how the rules were drawn (research R8) so they can be drawn
  again. The secret parts of the file are `salt` and `rules`. `draw.seed` is secret too, because
  it reproduces the rules.
- **Fingerprint per scope**:

  ```
  SHA-256("worked-all-secret-bonuses|<contest>|<scope>|<salt>|" + canonicalJson(rules))
  ```

  `canonicalJson` is the engine's existing canonical form, also used by `rulesHash`.
- **Check** (`checkSecrets(contest, secrets)`, async because it hashes). Each failure has a code:
  - the scopes must equal the commitments' scopes (`SECRETS_SCOPE_MISMATCH`);
  - every fingerprint must match (`SECRETS_FINGERPRINT_MISMATCH`, naming the scope);
  - every rule must validate as a multiplier (the usual condition codes);
  - the `contest` id must match (`SECRETS_CONTEST_MISMATCH`).

## 3. Engine types (pure)

| Type | Fields |
|---|---|
| `SecretScope` | `{ scope: string; salt: string; rules: SecretRule[] }` |
| `SecretRule` | `{ when: Condition; times: number; label: string; description: string; template?: string }` |
| `Credit` (changed) | Adds `secretRef?: string`, of the form `"<scope>#<index>"`. When set, `multiplierLabel` is `"Secret bonus ×N"`. |
| `BonusTemplate` | `{ id, kind, params, describe(p), when(p), label(p) }`. Plus `matches(minuteUtc, p)` for enumeration. Band and mode kinds have `activityDependent: true`. |
| `DrawSpec` | `{ times: number; count: number }[]`, drawn largest `times` first. |
| `DrawResult` | `{ poolVersion, seed, scopes: { scope, rules: (SecretRule & { coverage: number \| null })[] }[] }` |

**Engine functions**:

| Function | Purpose |
|---|---|
| `withSecrets(contest, scopes)` | Returns the contest with secret rules added (R5). |
| `secretFingerprint(contestId, scope)` | Computes a scope's fingerprint. Async. |
| `checkSecrets(contest, file)` | Checks a secrets file against the contest (section 2). |
| `drawBonuses(contest, spec, seed, opts)` | Draws rules from the pool (R8). |
| `BONUS_POOL` | The template pool. |
| `BONUS_POOL_VERSION` | The pool's version number. |
| `ENGINE_VERSION` | Becomes `0.9.0`. |

## 4. D1: migration `0010_secret_bonuses.sql`

```sql
CREATE TABLE contest_secrets (
  contest_id  TEXT    NOT NULL REFERENCES contests (id),
  scope       TEXT    NOT NULL CHECK (length(scope) BETWEEN 1 AND 48),
  salt        TEXT    NOT NULL CHECK (length(salt) = 32 AND salt NOT GLOB '*[^0-9a-f]*'),
  rules_json  TEXT    NOT NULL CHECK (json_valid(rules_json) AND json_type(rules_json) = 'array' AND length(rules_json) <= 32768),
  fingerprint TEXT    NOT NULL CHECK (length(fingerprint) = 64 AND fingerprint NOT GLOB '*[^0-9a-f]*'),
  stored_at   INTEGER NOT NULL,
  PRIMARY KEY (contest_id, scope)
);

-- A stored scope must always match a fingerprint committed in its contest's current rules_json
-- (FR-011, FR-012). It is enforced on insert and update, like contest_seeds' database-level guard.
CREATE TRIGGER contest_secrets_committed_insert BEFORE INSERT ON contest_secrets
WHEN NOT EXISTS (
  SELECT 1 FROM contests c, json_each(c.rules_json, '$.secretBonuses.commitments') j
   WHERE c.id = NEW.contest_id
     AND json_extract(j.value, '$.scope') = NEW.scope
     AND json_extract(j.value, '$.fingerprint') = NEW.fingerprint)
BEGIN SELECT RAISE(ABORT, 'a secret scope must match a fingerprint committed in its contest'); END;

CREATE TRIGGER contest_secrets_committed_update BEFORE UPDATE ON contest_secrets
WHEN NOT EXISTS (
  SELECT 1 FROM contests c, json_each(c.rules_json, '$.secretBonuses.commitments') j
   WHERE c.id = NEW.contest_id
     AND json_extract(j.value, '$.scope') = NEW.scope
     AND json_extract(j.value, '$.fingerprint') = NEW.fingerprint)
BEGIN SELECT RAISE(ABORT, 'a secret scope must match a fingerprint committed in its contest'); END;
```

- **Writes**: the rows are written in the same batch as `contest draft` (for a draft) or
  `contest amend` (for a published contest), only after `checkSecrets` passes. In that batch the
  `contests` row is written **before** the `contest_secrets` rows, so the triggers see the new
  fingerprints.
- **Updates**: the triggers refuse any insert or update whose `fingerprint` isn't committed in the
  contest's current `rules_json`.
  - **What they don't catch**: they don't recompute the hash, so a direct SQL edit of `salt` or
    `rules_json` that keeps the old fingerprint passes them. That mismatch is caught by
    `contest secrets --verify` (which `admin status` runs) and, after the reveal, by the public
    verifier.
  - **The reveal time**: the check that the scope's `revealAt` is still in the future is in the
    amend code (`SECRET_ALREADY_REVEALED`), because SQLite triggers can't read the request time.
    Revealed scopes can't change (FR-011).
- **Deletes**: none, except through the cascade path for a deleted draft contest.
- **Backups**: rows are in the encrypted owner backup only (research R7).

**Rollback**: restore the D1 backup taken before the migration (the same procedure as 0007).

## 5. State: a scope's life

```text
(drawn, private file) → stored (draft registered with --secrets)
       → committed (contest published: fingerprint frozen in rules_hash)
       → [amended: new salt+rules+fingerprint, audited; only before revealAt]
       → revealed (now ≥ revealAt: salt and rules public; explanations show labels)
```

A published contest with `secretBonuses` but no stored row for a scope can't score that scope's
bonuses. It is refused at publish (`SECRETS_MISSING`), and `admin status` names it.

## 6. Public response shapes (summary; see contracts/http-ui-cli.md)

- **`GET /contests/:id/rules`** adds the following. It is `null` until revealed:

  ```
  secretBonuses: [{ scope, fingerprint, revealsAt, revealed: { salt, rules: [{ times, label, description }] } }]
  ```

- **Explanation credit** adds `"secret": { "times": 3, "revealed": false }`. After the reveal it
  becomes `{ times, revealed: true, label, description }`.
- **Board JSON** adds `tiles: { values, digits }` when `callsignTiles` is set.

## 7. Presets

| File | Content |
|---|---|
| `contests/presets/scrabble-2026.json` | Eleven month segments, `letterValues` on `call`, the 2026 table. Each month's `rules.points.multipliers` holds the 2026 ×3 and ×2 rules **publicly**, with labels as in the C# comments. Also: aggregate `best per ["segment"] take 1`, the counting rule from R3, a year board and 11 month boards, and `tieBreak: ["score:desc"]`. No `secretBonuses`. |
| `contests/presets/scrabble-template.json` | The same game. Each month's `rules.points` has `letterValues` and no multipliers. It has `secretBonuses: { multipliers: [2, 3], stack: false, commitments: [] }`, which `contest bonuses draw` fills. Uploads close once at the end (Q2). It validates with no warnings. `contest check` notes `SECRETS_NOT_DRAWN` until it is drawn. |
| `contests/presets/__fixtures__/scrabble-2026/` | Synthetic logs for three synthetic entrants, `entrants.json`, `expected.json` and `rules.expected.md`. |
