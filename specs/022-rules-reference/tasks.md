# Tasks: Rules reference for people and AI agents

**Input**: Design documents from `specs/022-rules-reference/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/publishing.md, quickstart.md

**Tests**: test-first (constitution VIII). The coverage and staleness tests are written first and fail.

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Foundational (blocks every story)

- [X] T001 Failing test `packages/rules-engine/src/docs/docs.test.ts`:
  - `undescribed()` returns every `CONTEST_SPEC` node without a description (the expected result is empty), skipping the `kind` const inside tagged variants;
  - the same for every field, operator, pattern, dimension and tie-break;
  - generation is deterministic (two runs are equal).
- [X] T002 Extend `packages/rules-engine/src/schema/spec.ts`:
  - allow `description` on the `const`, `scalar` and `tagged` nodes, and `examples` on any node;
  - `json-schema.ts` emits `examples`, and descriptions for const and tagged variants.

  Every preset must still validate; the existing schema tests must stay green.
- [X] T003 Add registry metadata in `packages/rules-engine/src/registry/registry.ts` and the descriptor files:
  - `FieldDescriptor.adif?` (CNTY, STATE, SIG, SIG_INFO, IOTA, POTA_REF, SOTA_REF, WWFF_REF, BAND, MODE, QSO_DATE/TIME_ON, GRIDSQUARE, MY_GRIDSQUARE, …; omitted for derived fields);
  - `OperatorDescriptor.operand { type, description }`;
  - `TIE_BREAK_DOCS`.

## Phase 2: User Story 1 - An organiser looks up what a rule can say (P1) 🎯 MVP

**Independent test**: `docs/rules-reference.md` covers every section and the whole vocabulary, with examples; the coverage test passes.

- [X] T004 [US1] Write a description (plus allowed values or an example where it helps) on every node of `CONTEST_SPEC` and its sub-specs in `packages/rules-engine/src/schema/spec.ts`. Each one says what the setting changes in scoring, in plain English.
- [X] T005 [P] [US1] Write the operand docs for every operator in `packages/rules-engine/src/registry/operators.ts`, the ADIF source for every field in `fields.ts`, and a description for each tie-break in `tiebreaks.ts`.
- [X] T006 [US1] `packages/rules-engine/src/docs/reference.ts`:
  - builds the `reference@1` model: sections in spec order, flattened settings (path, type, required, allowed, description), one example per section from a fixed preset;
  - a missing preset path throws, naming it;
  - arrays are trimmed to 3 items.
- [X] T007 [US1] `packages/rules-engine/src/docs/markdown.ts`: model to `docs/rules-reference.md`, laid out as:
  - an intro and how a file fits together;
  - per section: a description, a settings table and the example;
  - the predicate language;
  - the vocabulary tables (fields with type and ADIF, operators with operand, patterns with examples, dimensions, totals, bonuses, tie-breaks);
  - the list file format.
- [X] T008 [US1] Extend `scripts/gen-schema.ts` to write every generated file: `contests/schema/contest@1.schema.json`, `contests/schema/registry@1.json`, `docs/rules-reference.md`, and `apps/web/public/schema/{contest@1.schema.json,list@1.schema.json,registry@1.json,reference@1.json,rules-for-agents.md}` plus `apps/web/public/llms.txt`.
- [X] T009 [US1] Failing, then passing, `scripts/ops/generated-docs.node.test.ts`: every generated file on disk equals a fresh generation; on a difference it names the file and says `npm run gen:schema`.

## Phase 3: User Story 2 - An AI assistant helps write and check a contest (P1)

**Independent test**: an agent given only `llms.txt` and the files it links to writes three valid schemes.

- [X] T010 [P] [US2] `packages/rules-engine/src/docs/vocabulary.ts`: the `registry@1` JSON per data-model.md, sorted and deterministic.
- [X] T011 [US2] Write `docs/rules-for-agents.md`:
  - the workflow: start from a preset with `contest new`, then edit, `contest validate`, `contest preview --logs`, the playground, `contest draft`/`publish`;
  - the rules: id format, only registry names, frozen published rules and `amend`, UTC times, `$schema` for editors;
  - reading refusal messages (code, path, reason, "did you mean");
  - a recipe per scheme type, each naming the preset to start from.
- [X] T012 [US2] `llms.txt` generator per contracts/publishing.md (in `scripts/gen-schema.ts` or `docs/`).
- [X] T013 [P] [US2] Test `scripts/ops/agent-guide.node.test.ts`:
  - every `npm run …` command and subcommand the guide names exists (package.json scripts, admin help);
  - every preset it names exists;
  - every `llms.txt` link points at a generated file or a site route.

## Phase 4: User Story 3 - Find it from the site (P2)

**Independent test**: the public addresses answer on a local site; the playground and help link to them.

- [X] T014 [P] [US3] Failing component test `apps/web/src/pages/rules-reference.test.tsx`: `/rules-reference` renders the model (an h1, one h2 per section, settings tables with headers, examples, vocabulary tables).
- [X] T015 [US3] Build `apps/web/src/pages/RulesReference.tsx` (fetching `/schema/reference@1.json` and `/schema/registry@1.json`), add its route and title in `apps/web/src/App.tsx`, and wrap tables in focusable scroll regions.
- [X] T016 [US3] Links:
  - in `apps/web/src/pages/Playground.tsx`: "Rules reference" and "Contest schema (JSON)";
  - in `apps/web/src/pages/Help.tsx`: a "Writing contest rules" section linking the reference, `/llms.txt` and the agent guide.

  Update the page tests.
- [X] T017 [US3] e2e `tests/e2e/rules-reference.spec.ts`:
  - each public address answers 200 with the right content type and the generated content;
  - the page passes axe in both themes;
  - it doesn't scroll sideways at 320 px.

## Phase 5: Polish

- [X] T018 Every preset validates (`npm run contest -- validate contests/presets/*.json`); `npm test`, typecheck, lint, Prettier (new files and files clean at HEAD); the 019 checklist includes `/rules-reference`.
- [X] T019 The bundle budget: `npm run build` and `scripts/check-bundle.ts`, with the result recorded in `docs/FREE_TIER_BUDGET.md`.
- [X] T020 Agent trial (SC-003): a subagent given only `llms.txt` and the generated files writes the three schemes in quickstart.md, each validated with `npm run contest -- validate`. Record the results in the spec's notes and fix any documentation gap it shows.
- [X] T021 Records: `docs/TRACEABILITY.md` (022), `docs/playground.md` (links), the README's docs list; mark the tasks done.
- [X] T022 Commit, push (it deploys), watch CI and Deploy, and check the public addresses on the live site.

## Notes (2026-12-05)

- The descriptions live in `schema/spec-docs.ts`, keyed by each setting's path (docs/walk.ts), not
  inline in spec.ts. The coverage test makes them complete and exact (nothing missing, nothing
  stale), so they're written once and can't drift.
- Agent trial (T020): a fresh agent given only `llms.txt` wrote all three schemes, each valid first
  time. Its nine documentation gaps were fixed:
  - board and period contact rules add to the contest's;
  - a missing field fails even `ne`;
  - propPath and other values listed;
  - the custom-field validSet;
  - how `best` works;
  - redefining built-in classifications;
  - awards are optional;
  - where `contest new` writes;
  - the local database for preview.
- The JSON Schema defines a field's condition once (`$defs.condition`): 137 KB rather than 353 KB.
- T019: the reference page loads as its own chunk; the largest chunk is unchanged.

## Dependencies

Phase 1 → US1 (T004–T009) → US2 (T010–T013, using the generator) → US3 (T014–T017, serving the generated files) → Polish.
