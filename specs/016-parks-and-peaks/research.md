# Research: Worked All Parks & Peaks

**Feature**: 016 · **Date**: 2026-12-04 · **Spec**: [spec.md](spec.md)

What the engine does today, read from the code:
- **The entity is one value per contact.** It is `values[entityOf]`, where `entityOf` names a
  field or a contest's own **dimension** (`dimensions`, a named classification of one field:
  `{ of, map, else }`). A dimension is accepted anywhere a field is, including `entity.of`
  (`semantic.ts` `qsoFieldType`).
- **One candidate credit per contact per leaderboard** (`mapQso`, ADR-0003). The worker keeps the
  winning credit per `(contest, board, player, key)` in `credits`, and `reduceBoard` sees only
  winners.
- **Bonuses** (`completeSet`, `workedList`, `firstToComplete`) are computed from winners in reduce
  or rank.
- **Own-station fields** exist (`stationCall`, `operator`, `myGrid`, `stationSource`, group
  "own"). There is none for the entrant's own park or summit.
- **radio-kit** reads `POTA_REF`, `SOTA_REF` and `WWFF_REF` (upper-cased, whole string) when
  `extended` is requested. It doesn't read `MY_POTA_REF`, `MY_SOTA_REF` or `MY_WWFF_REF`.
- **`contacts`** is WorkedAll's own table: it has `pota_ref`, `sota_ref` and `wwff_ref`, each at
  most 32 characters. A repeat upload of a contact updates only `last_import_id`, `custom_json`
  and `updated_at` (`store.ts`).

---

## R1. One collection from several fields: a `firstOf` dimension

- **Decision:** a dimension may be defined as `{ "firstOf": ["potaRef", "wwffRef", "sotaRef"] }`
  instead of `{ of, map, else }`. Its value is the value of the first listed field that has one,
  or none.
  - Usable wherever a dimension is: as the entity, in `countOncePer`, in conditions, and as a
    breakdown.
  - Between 2 and 8 fields. Each must be a known field, a custom field, or another dimension, with
    no cycles. All must have the same type.
- **Rationale:**
  - dimensions are already the document's place for named derived values, so the vocabulary grows
    by one shape, not a new section;
  - `entity.of` stays a single name, so the entity code, the rules text and `contest move` are
    unchanged;
  - the same primitive serves the own references (R4).
- **Alternatives:**
  - `entity.of` as an array: it only works for the entity, and every reader of `entity.of`
    changes;
  - a built-in `outdoorRef` field: it fixes the order and the set in code (constitution III);
  - one credit per reference on a contact: it breaks ADR-0003's one credit per contact per
    leaderboard.
- **Values from different fields share one collection.** POTA (`GB-0001`), WWFF (`GFF-0001`) and
  SOTA (`G/LD-001`) references have distinct formats, so they can't collide. The ADR notes that, in
  general, equal values from two fields count as one.

## R2. The entrant's own references

- **Decision:**
  - **radio-kit** reads `MY_POTA_REF`, `MY_SOTA_REF` and `MY_WWFF_REF` as `myPotaRef`,
    `mySotaRef` and `myWwffRef`. They are extended fields, normalised exactly like their worked
    counterparts (trimmed, upper-cased), and present only when the record has a value. This is a
    local kit commit (R8).
  - **Storage:** migration `0009_own_refs.sql` adds `my_pota_ref`, `my_sota_ref` and `my_wwff_ref`
    to `contacts`, each with a `length <= 32` check, as for the worked references. This adds
    columns, not rows (FR-017).
  - **Engine fields:** `myPotaRef`, `mySotaRef` and `myWwffRef` in group "own" ("your own POTA
    park reference", and so on).
  - **Repeat uploads fill, never overwrite:** on conflict, each column becomes
    `COALESCE(contacts.my_x, excluded.my_x)`. Re-uploading a log from before 016 adds its own
    references, and the upload's usual scoring of its contacts then counts them. Nothing that a
    contest already reads changes (FR-014).
- **Over-long values:** a value over 32 characters is handled exactly as an over-long worked
  reference is today. The tasks confirm what that is, and a test pins it.

## R3. Reference lists ("two-fers")

- **Decision:** the six reference fields (`potaRef`, `sotaRef`, `wwffRef` and the three own ones)
  give the **first reference of a comma-separated list**, trimmed. The stored value stays as
  logged.
- **Why the engine and not the kit:** ADIF defines these as lists. The kit keeps what was logged,
  and choosing one reference from a list is a scoring rule. That makes it the engine's job, stated
  in the ADR.
- **Effect on 012's presets:**
  - **Before:** a two-fer `GB-0001,GB-0002` counted as one odd park, "GB-0001,GB-0002".
  - **After:** it counts as GB-0001.

  This needs an engine version bump, 0.8.0 (constitution VIII). No contest using these fields has
  opened, and the 012 fixtures contain no lists, so every golden result stays the same (FR-013).
  The ADR records the correction.
- **Rules text (analysis H1, M1):**
  - the rules page must say how lists count (constitution III: the text and the scoring must
    agree), so `parks-2028`'s and `summits-2028`'s `rules.expected.md` gain the sentence;
  - their `text.notes` stop saying the full idea can't be expressed, and point to
    `parks-peaks-2028`;
  - both are reviewed changes. No other golden text changes.

## R4. The activation bonus: an `eachValue` bonus and bonus credits

- **Decision:** a new bonus kind:

  ```json
  { "kind": "eachValue", "of": "activated", "points": 5, "label": "Places activated" }
  ```

  It gives `points` for each different value of `of` among the entrant's contacts that pass the
  contest's **contact rules**.
- **What "pass the contact rules" means.** These checks apply:
  - entrant eligibility;
  - the period, and the segment's upload deadline;
  - bands, modes, propagation and station;
  - required custom fields;
  - conditions (`where`).

  These don't:
  - the entity being present;
  - the `countOncePer` dimensions;
  - the valid set.

  So an activator's contact with a home station, which has no worked reference, still counts
  towards the activation (spec edge case). It must still meet the conditions. In
  `parks-peaks-2028` that means working a station in the UK and Crown Dependencies, and the guide
  says so.
- **How it reaches reduce:** `mapQso` emits, besides the board's usual credit, one **bonus
  credit** per `eachValue` bonus whose `of` has a value:
  - its key is `#<bonus index>|<encoded value>`. `#` is always percent-encoded in ordinary keys, so
    the two kinds can never collide;
  - its points are 0, and its dims are `{ [of]: value }`.

  Bonus credits merge by "earliest wins" like any other credit, so incremental scoring still equals
  a full rebuild. The worker stores and merges them with no change, because the key is opaque to
  it.
- **ADR-0003 is refined, not broken** (analysis M5):
  - a contact still earns at most one **ordinary** credit per leaderboard, so it never counts twice
    towards the collection;
  - bonus credits are a second, separate kind.

  ADR-0022 says so, and ADR-0003 gains a "Refined by ADR-0022" line.
- **Reduce:**
  - bonus credits are set aside before the existing reduction, so a document without `eachValue`
    reduces byte-identically;
  - for each `eachValue` bonus, `n` is the number of distinct keys. A single `BonusAward` follows:
    - its label is `"<label>: <n>"`;
    - its points are `n × points`;
    - its `at` is the latest first-seen time.

  The award is added to the total and `reachedAt`.
  - `entities` and `credits` in the score count ordinary credits only.
- **Scope:** `eachValue` is allowed with the `sum`, `count` and `best` aggregates. With
  `segments` or `bingo` it is refused by validation ("isn't available with … yet"). Neither has a
  use for it, and allowing it would need per-segment bonus credits. The ADR records this.
- **Alternatives:**
  - **Reduce over every contact:** the worker reduces stored winners, not contacts. Changing that
    breaks the incremental design (ADR-0003).
  - **Counting activations on the hunting credit:** an activating contact with no worked reference,
    or a duplicate one, has no winning credit, so its activation would be lost.
  - **A second leaderboard for activations:** scores on separate boards aren't added together.
  - **Programme thresholds** (10 contacts for POTA, 4 for SOTA): kept out by the spec's
    Assumptions. A later `minContacts` could be added to `eachValue` without breaking documents.

## R5. Readers of `credits` and privacy

Bonus credits carry the entrant's own reference in `dims_json`. The readers that mean "the
references collected", or that are public, filter them out with `key NOT LIKE '#%'`:

| Reader | Purpose | Change |
|---|---|---|
| `public/entrant.ts:120` | entities on the entrant's map or grid | filter |
| `public/entrant.ts:248` | public per-entity listing | filter (privacy) |
| `public/activity.ts:25` | public activity | filter (privacy) |
| `scoring/store.ts:355,377` | counted credits per contest, for upload summaries | filter (counts references) |
| `scoring/contacts.ts:158` | the entrant's "counted / not counted" contact filter | none: a contact that only activates *is* counted |
| `public/bingo.ts:102` | Bingo only | none (`eachValue` is refused with Bingo) |
| `winners.ts`, `rebuild.ts`, `routes/scoring.ts` | merge, rebuild, the entrant's own view | none |

The tasks add a test that no public response contains an own reference (FR-008, constitution VII).

## R6. Free plan

- **Rows:** contacts gain 3 nullable columns. Credits gain at most one row per distinct place per
  entrant per leaderboard: typically tens a season.
- **Writes:** `writeWinners` writes only changed winners. A 20,000-contact log from a few parks
  writes only a few bonus winners.
- **CPU:** per contact, one more `get` and, when the contest has the bonus, one object. The 014
  AC5 measurement (20,000 contacts, every batch within budget) runs again with own references
  added to its synthetic log.

## R7. Rules text and explanations

- **Rules text:**
  - **A `firstOf` entity** reads: "Each contact counts for its park reference (POTA_REF); if it has
    none, its WWFF reference (WWFF_REF); if none, its summit reference (SOTA_REF). Contacts with
    none of these don't count."
  - **`eachValue`** reads: "You earn 5 points for each different place you operate from (your own
    park, WWFF or summit reference: MY_POTA_REF, MY_WWFF_REF, MY_SOTA_REF), counted once each."
  - **Reference lists** add: "If a field lists more than one reference, the first one counts."
- **Explanations:**
  - "counted: new reference GB-0001 (park)": the kind is the supplying field's registry noun;
  - a missing entity names all three fields;
  - an activating contact adds "Also counts towards your places activated (GB-0002)".

  Explanations are shown only to the entrant and the organiser.

## R8. radio-kit change and adoption

- **Kit state:** 0.1.0 is prepared, and its tag is pending the owner.
- **Decision:** the three fields are added to `QsoInput`, `QsoExtras`, `QSO_EXTENDED_FIELDS` and
  the ADIF `EXTENDED` map, with tests. The change is a local commit noted as the next version's
  first change. There is no push, tag or visibility change (memory: kit private; FR-016).
- **Adoption:** WorkedAll uses the kit through its `file:` link, so it sees the change at once.
  `check:kit-link` must still pass.
- **War Machines:** unaffected. It doesn't request extended fields, and the change only adds
  optional keys.

## R9. The preset and its fixtures

- **The document:** `parks-peaks-2028` copies `parks-2028`'s entry, contacts, awards and ranking,
  and adds:
  - dimensions `ref = firstOf [potaRef, wwffRef, sotaRef]` and
    `activated = firstOf [myPotaRef, myWwffRef, mySotaRef]`;
  - `entity { of: "ref", label: "reference" }`;
  - the bonus `eachValue` on `activated`, 5 points, labelled "Places activated".
- **Fixtures:** synthetic, worked by hand, using the G, GM, GW and GI stations that 012 R3 used.
  The references are made up, in the right formats. The logs cover each acceptance scenario in the
  spec:
  - one log per kind;
  - a duplicate, a two-fer, and a park that is also a WWFF area;
  - a non-UK station;
  - an activator on two days, a park-to-park contact and a home-station contact;
  - a contact outside the period;
  - an activator only.
- **Every runtime:** the 012 harness scores each fixture in Node and in the Worker pool.
- **The playground and `contest new --from`:** they list presets from `contests/presets/`.

## R10. Schema

- **Decision:** contest@1 gains two backwards-compatible variants:
  - the dimension becomes `oneOf [classification, { firstOf }]`;
  - the bonus `oneOf` gains `eachValue`.

  The schema is regenerated from `spec.ts`, and every existing document still passes. The ADR
  states it, following ADR-0017's precedent for 011.

## R12. The browser upload drops optional fields (found by analysis, C1)

- **Finding:**
  - `apps/web/src/upload/preview.ts` calls `recordToQsoInput(r)` without `{ extended: true }`, and
    `toSend` is built from those records, so a real upload has never sent `POTA_REF`,
    `MY_GRIDSQUARE`, `SAT_NAME` or the other optional fields;
  - the organiser preview (`scripts/admin/preview.ts`), the playground and the engine fixtures all
    pass `extended`. That is why 012's tests passed while its Parks, Summits, Kilometre Club and
    Satellites schemes couldn't work for entrants;
  - the server accepts the fields: the kit's `isQsoInputShape` allows every `QSO_EXTENDED_FIELDS`
    key, at most 32 characters each.
- **Decision:** the upload page reads ADIF with `{ extended: true }`. A test uploads through
  `POST /imports`, the request entrants use, and finds the fields stored. ADR-0022 records it as a
  005 defect found in 016.
- **Request size:**
  - a record can now carry 22 fields of up to 32 characters;
  - 125 records at that worst case come to about 137 KB of JSON, over `MAX_BATCH_BODY_BYTES`
    (128 KB);
  - a typical record (a few optional fields) is far smaller.

  **Decision:** the upload page splits a batch that would exceed the limit, so each request stays
  ≤ 128 KB, with a test at the worst case. The server's limits and the Free-plan CPU per batch are
  unchanged: fewer records per request means less work, not more.
- **WAE 2027:** it uses no optional field, so its scoring is unaffected. Its uploads carry a few
  more bytes.

## R11. The engine version and stored results

- **Decision:** 0.8.0. The compiled cache key includes the engine version, so cached rules recompile
  once.
- **Stored contests:**
  - no stored contest uses the reference fields;
  - WAE 2027 opens on 1 January 2027 and doesn't use them either.

  Scores rebuilt under 0.8.0 are therefore identical, checked by the acceptance audit's AC1 and AC4.
  The same happened at 0.6.0 and 0.7.0.
