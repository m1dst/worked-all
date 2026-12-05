# Contract: rules engine (023)

These are additions to `@worked-all/rules-engine`. Everything is pure, apart from the async
fingerprint functions, which use WebCrypto through radio-kit `sha256Hex`.

## Letter values

```ts
// points.value
type LetterValues = { fn: 'letterValues'; of: 'call' | 'baseCall'; values: Record<string, number>; digits?: 'face' | 'table'; partial?: boolean };

/** The value of one callsign, with each character's part, for explanations and tiles. */
export function letterValue(call: string, lv: LetterValues): { total: number; parts: { ch: string; value: number }[] };
```

| Case | Result |
|---|---|
| Default table, `K1ABC` | 13: K 5, 1 1, A 1, B 3, C 3 |
| `of: "call"`, `G4ABC/P` | value(G4ABC) + 3. The `/` scores 0. |
| `of: "baseCall"`, `G4ABC/P` | value(G4ABC) |
| No call (`baseCall` absent) | 0 points. The explanation says "no callsign to score". |

**Rules text** (`renderRules`):
- "Each contact scores the letters of the worked callsign, like a Scrabble word:"
- Then the values grouped by value, ascending: "1 point: A, E, I, L, N, O, R, S, T, U".
- Then "Digits score their face value; any other character scores nothing."
- Then a worked example on the first board's example call (`K1ABC`, or the first call in
  `rules.example` if given).

**Explanation line**: `"K1ABC: K 5 + 1 1 + A 1 + B 3 + C 3 = 13"`. With a multiplier:
`"… = 13 × 3 (Friday tea time) = 39"`. With an unrevealed secret: `"… = 13 × 3 (secret bonus) = 39"`.

## Secret bonuses

```ts
export interface SecretRule { when: Condition; times: number; label: string; description: string; template?: string }
export interface SecretScope { scope: string; salt: string; rules: SecretRule[] }
export interface SecretsFile { format: 'worked-all/secret-bonuses@1'; contest: string; draw?: DrawRecord; scopes: SecretScope[] }

export function validateSecretsFile(json: unknown): ValidationResult;              // shape, codes, paths
export function checkSecrets(contest: Contest, file: SecretsFile): Promise<Problem[]>; // fingerprints, scopes, times ∈ multipliers
export function secretFingerprint(contestId: string, s: SecretScope): Promise<string>;
export function withSecrets(contest: Contest, scopes: readonly SecretScope[]): Contest;
export function revealAt(contest: Contest, scope: string): string;                  // RFC 3339
```

**What `withSecrets` does**: it returns a new contest. For each scope, it appends that scope's
rules to that segment's effective `points.multipliers`. If the segment has no `rules.points`, it
first copies the contest's points into it. The scope `"*"` appends to the contest's points and to
every segment with its own points. Appended entries are tagged internally, and compiled
`pointsOf` returns:

```ts
{ points, multiplierLabel: 'Secret bonus ×3', secretRef: 'jan#0' }
```

**Labels and stacking**:
- **Largest only** (`stack: false`): when the largest hit is a public multiplier, it keeps its
  public label. Ties between a public and a secret multiplier of the same size resolve to the
  public one, so nothing secret is implied.
- **Stacking** (`stack: true`): the label joins the public labels and one "secret bonus ×N" part.

**Guarantees**:
- `withSecrets(c, [])` deep-equals `c` (no secrets).
- Compiling `withSecrets` is deterministic, so the cache key `rules_hash` plus the scopes'
  fingerprints identifies it.
- **Rules text**: rendering a contest with `secretBonuses` and no revealed scopes produces:
  > "This contest has secret bonuses. At certain times, contacts are worth ×2 or ×3 (only the
  > largest applies). They are the same for everyone, fixed before the contest started, and
  > revealed when uploads close on 5 December 2027. Fingerprints: Jan 3f9c…, …"

  `renderRules(contest, { revealed: SecretScope[] })` lists the revealed rules under each period,
  with label, description and multiplier.
- **Explanations**: `explain(…, { revealed })` maps `secretRef` to the label and description only
  for revealed scopes.

## Time field

`dayFromMonthEnd`: number; 1 on the month's last day (UTC). Rules text: "the last day of the month"
for `eq 1`, otherwise "N days before the end of the month".

## Bonus pool and draw

```ts
export const BONUS_POOL_VERSION = 1;
export const BONUS_POOL: readonly BonusTemplate[];

export interface DrawSpecItem { times: number; count: number }
export interface DrawOptions { exclude?: string[]; scopes?: string[] /* default: every segment, else ["*"] */; only?: string /* redraw one scope */; keep?: SecretsFile /* other scopes unchanged */ }

export function drawBonuses(contest: Contest, spec: DrawSpecItem[], seed: string, opts?: DrawOptions): DrawResult; // throws DrawError { code: 'POOL_EXHAUSTED', scope, reason }
export function coverage(contest: Contest, scope: string, when: Condition): number | null; // share of minutes matched; null if band/mode-dependent
```

**The pool** (version 1). Each item is a template kind with its parameter range and an example
description:

| Kind | Parameters | Example description |
|---|---|---|
| `fixedMinute` | hh:mm (from a curated list: 00:00, 07:07, 08:08, 09:00, 11:11, 12:00, 12:34, 13:37, 17:00, 18:18, 20:20, 21:21, 22:22, 23:59) | "13:37 UTC, every day" |
| `fixedMinuteOnWeekday` | weekday × curated hh:mm | "Thursdays at 11:11 UTC" |
| `wholeHour` | hour 0–23 | "12:00 to 12:59 UTC, every day" |
| `hourOnWeekday` | weekday × hour | "Fridays from 17:00 to 17:59 UTC" |
| `dayOfMonth` | 1–31 (must exist in the scope) | "the 14th, all day" |
| `nthWeekday` | n 1–4 × weekday | "the first Monday, all day" |
| `lastDayOfMonth` | none | "the last day of the month, all day" |
| `friday13` | none (needs one in the scope) | "Friday the 13th, all day" |
| `minuteSet` | 3 minutes from a curated list of sets ({3,7,11}, {1,2,3}, {15,30,45}, {11,22,33,44,55}, primes) | "minutes 3, 7 and 11 of every hour" |
| `minuteDivisible` | n ∈ {7, 11, 13, 17} | "any minute divisible by 13 (:00, :13, :26, :39, :52)" |
| `themedDate` | New Year's Day, Valentine's Day (14 Feb), Pi Day (14 Mar), the longest day (21 Jun), Halloween (31 Oct), Bonfire Night (5 Nov), Christmas Eve (24 Dec), Leap Day (29 Feb, if present) | "Halloween (31 October), all day" |
| `bandOrMode` | band ∈ {6m, 4m, 2m, 70cm, 160m, 60m} or mode group ∈ {CW, Data} | "contacts on 6m" (coverage `null`) |

**Draw guarantees** (research R8):
- The same arguments give the same `DrawResult`.
- Every drawn rule matches at least one minute of its scope and not every minute.
- No two drawn rules in the contest share a `when`.
- The same kind is never used twice in one scope, and not in consecutive scopes while alternatives
  exist.
- `POOL_EXHAUSTED` is thrown, with nothing returned, when a scope can't be filled.
