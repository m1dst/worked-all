# ADR-0022: Parks & Peaks primitives: `firstOf` dimensions, own references and the `eachValue` bonus

**Status:** Accepted · **Date:** 2026-12-04 · **Spec:** 016 · **Research:** 016 R1–R12 · **Engine version:** 0.8.0

## Context
WORKED_ALL_SPEC §6 sketches "Worked All Parks & Peaks": parks, WWFF areas and summits worked count
together, with a bonus for activating (operating from a park or summit yourself). 012 shipped it as
two presets, `parks-2028` and `summits-2028`, with no engine work, by the owner's choice then. The
rules vocabulary couldn't:

- collect several log fields as one collection;
- read the entrant's own reference (`MY_POTA_REF` and so on);
- give points for each different value of a field, from contacts that collect nothing themselves.

Constitution III says a scheme that can't be expressed is a missing generic primitive, added with an
ADR, tests and an engine version.

## Decision
1. **`firstOf` dimensions** (research R1). A named dimension may be `{ "firstOf": [names] }`: the value
   of the first of 2–8 fields or dimensions that has one. It works wherever a dimension does: as the
   entity, in `countOncePer`, conditions, breakdowns and as a bonus's `of`. Validation refuses
   unknown or repeated names, a cycle through other dimensions, a mix of types, and `firstOf`
   together with a classification. As the entity, a contact with none of the fields is
   `FIELD_MISSING`, and its explanation names every field; a counted contact names the kind of
   place, from the field that supplied it ("GB-0001 (park)").
2. **Own references** (R2, R8). radio-kit reads `MY_POTA_REF`, `MY_SOTA_REF` and `MY_WWFF_REF` with
   `{ extended: true }` (a local kit commit). The engine gains the fields `myPotaRef`, `mySotaRef`
   and `myWwffRef` (group "own"). Migration 0009 adds three nullable columns to `contacts`, at most
   32 characters each. Contacts stored before read NULL. A repeat upload fills an empty optional
   column and never overwrites one, and the upload is scored with the stored values, so it gives
   what a rebuild gives.
3. **Reference lists** (R3). The six reference fields give the first item of a comma-separated value,
   trimmed. A two-fer (`"GB-0001,GB-0002"`) counts its first reference. The rules page says so
   wherever a reference field is used.
4. **The `eachValue` bonus** (R4): `{ kind: "eachValue", of, points, label }`. It gives points for each
   different value of `of` among the contacts that meet the contest's contact rules (eligibility,
   period, bands, modes, propagation, station, required custom fields and conditions). The entity,
   `countOncePer` and the valid set are not required: a contact with a home station still
   activates.
   - `mapQso` emits a **bonus credit** for it, alongside the board's ordinary credit if any. Its key
     is `#<index>|<value>`: an ordinary key never starts with `#`, because its values are
     URI-encoded. Its points are 0 and its dims are `{ [of]: value }`. `isBonusKey` is exported.
   - Bonus credits merge "earliest wins" like any credit, so incremental scoring equals a rebuild
     for any upload order and batch split (property-tested).
   - `reduceBoard` sets bonus credits aside, reduces the rest exactly as before, then adds one award,
     `"<label>: <n>"`, worth n × points. `Score.entities` and `Score.credits` count ordinary credits
     only. A contest without `eachValue` reduces byte-identically.
   - Public readers of `credits` exclude bonus keys (R5), so where an entrant operated from is never
     public. Their leaderboard row shows the award ("Places activated: 2 +10"), as for any bonus.
5. **The preset `parks-peaks-2028`**: the first of park, WWFF area and summit, each counted once;
   5 points for each place activated.
6. **contest@1 gains two additive variants** (R10): the `firstOf` dimension and the `eachValue`
   bonus. Every existing document is unchanged and valid.

### ADR-0003, refined
ADR-0003's rule stands: one **ordinary** credit per contact per leaderboard, earliest wins. A
contact may also earn one **bonus credit** per `eachValue` bonus. Bonus credits live in the same
table and merge the same way, but under keys that can't collide with ordinary ones, and they never
count as entities or credits.

## Alternatives rejected
- **A list-valued entity** (a contact counting for several references, R1): it breaks ADR-0003's one
  credit per contact per leaderboard, and every reader of `credits`.
- **The activation as an ordinary credit on a hidden leaderboard** (R4): an activating contact often
  has no worked reference, so it would fail the entity check; and a hidden board can't add to the
  visible one's score.
- **Activations computed in reduce from all contacts** (R4): reduce sees only winning credits, so it
  would need every contact, which breaks the incremental model and the Free plan budget.
- **Reading the first of a list in radio-kit** (R3): which reference counts is a scoring rule, so it
  belongs in the engine; the kit stores the field as logged.

## Scope limits
- `eachValue` is refused with the `segments` and `bingo` aggregates, and in a period's own rules.
- One contact makes an activation; programme thresholds (such as POTA's 10 contacts) aren't
  modelled.
- "UK" is decided by the worked station's country, as in 012; a reference's prefix isn't read.
- Hand-entered contacts carry no own reference.

## Consequences
- **Two template rules texts change**, reviewed line by line (spec FR-013): `parks-2028` and
  `summits-2028` gain the reference-list sentence, and their note saying the full idea "can't be
  expressed" now points to `parks-peaks-2028`. The two-fer correction changes their scoring for a
  listed value: before 016 a two-fer's whole text (`"GB-0001,GB-0002"`) was one odd reference, and
  now its first reference counts. Their fixtures have no two-fers, so their expected results are
  unchanged, and no stored contest uses these presets (they are templates).
- **A 005 defect found by analysis** (R12): the browser upload page read ADIF without `extended`,
  so no real upload ever carried references, locators of your own, satellite or propagation
  fields. 012's Parks, Summits, Kilometre Club and Satellites schemes would have scored nothing
  from a real upload. The page now sends them, and picks a smaller batch whenever a request would
  pass the server's 128 KB limit (the server, its limits and the import protocol are unchanged).
  Because optional fields now arrive, a contact first sent without them and sent again with them
  is filled (never overwritten), and scored with what is stored.
- **Engine 0.8.0**: the cache key moves with the version, as at 0.6.0 and 0.7.0.
- **Free plan** (docs/FREE_TIER_BUDGET.md, 016): three columns, no extra row per contact; bonus
  credits are at most one per place per entrant per leaderboard; upload batches stay at 20
  queries cold and 17 warm.
