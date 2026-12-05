# Implementation Plan: Rules reference for people and AI agents

**Branch**: `022-rules-reference` (on Worked All's `main` working copy, as for 016–021) | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/022-rules-reference/spec.md`

## Summary

Describe the contest format once, beside the engine's own definitions, then generate everything
from that:

- **The schema:** descriptions and examples on every setting.
- **A vocabulary file:** every field, operator, pattern, dimension, total kind, bonus kind and
  tie-break, in structured form.
- **The reference:** a reference model that the docs Markdown and a site page both render.
- **For agents:** an `llms.txt` index, plus a hand-written agent guide.

One command writes them all, and a test fails if they're stale or anything is undescribed. The site
serves them as static files and links them from the playground and the help page.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node ≥ 22.12

**Primary Dependencies**: the rules engine (`packages/rules-engine`): `schema/spec.ts`,
`registry/*`, `schema/json-schema.ts`. The web app (React 19, Vite 8). No new dependencies.

**Storage**: none. The generated files live in the repository:

| File | Contents |
|---|---|
| `contests/schema/contest@1.schema.json` | existing |
| `contests/schema/registry@1.json` | new: the vocabulary |
| `docs/rules-reference.md` | new: the reference |
| `apps/web/public/schema/…` | copies served by the site |
| `apps/web/public/llms.txt` | new: the agent index |

**Testing**: Vitest:
- `rules-engine`: coverage of descriptions; the generator is deterministic.
- `admin-node`: the generated files match.
- `web`: the reference page and the links.
- e2e: the public addresses answer.

**Target Platform**: Node (the generator), browsers (the reference page), static assets (Workers)

**Project Type**: library additions (the engine) plus a web page

**Performance Goals**: static files only; the reference page renders a ~100 KB JSON model at most.

**Constraints**:
- no change to validation or scoring (constitution III, IV);
- descriptions written once (spec.ts and the registry);
- no personal data in public files;
- no outside requests.

**Scale/Scope**:
- about 150 schema properties to describe;
- 52 fields, about 15 operators, about 8 patterns, 2 default dimensions, 5 total kinds, 4 bonus
  kinds, 4 tie-breaks.

## Constitution Check

| Principle | How this plan meets it | Gate |
|---|---|---|
| I. Free-tier first | Static files from Workers assets; no Worker CPU, no D1. | ✓ |
| II. Portable | The documents describe the engine, not a club; every installation serves the same files. | ✓ |
| III. Contests are data | The format is documented from the engine's own definitions, so the documentation can't drift; the format is unchanged. | ✓ |
| IV. Deterministic scoring | Untouched. The generator is deterministic (stable ordering). | ✓ |
| V. Frozen rules | The guide explains frozen published rules and amendments. | ✓ |
| VI. One copy | Descriptions are written once, in the engine; nothing is copied by hand. | ✓ |
| VII. Privacy | The examples come from presets (schemes, synthetic callsigns); a test checks the public files hold no callsigns other than pattern examples. | ✓ |
| VIII. Test-first | The coverage and staleness tests come first and fail on the current code (4 descriptions). | ✓ |
| IX. Accessible | The reference page uses the site frame, headings, tables with headers and the 019 checklist. | ✓ |

Post-design re-check: ✓.

## Project Structure

```text
specs/022-rules-reference/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/
│   └── publishing.md     # public addresses, llms.txt, links
│   (the registry@1 and reference@1 shapes are in data-model.md)
└── checklists/requirements.md
```

```text
packages/rules-engine/src/schema/spec.ts          # descriptions (+ examples) on every node
packages/rules-engine/src/schema/json-schema.ts   # emits examples; descriptions on const/tagged variants
packages/rules-engine/src/registry/registry.ts    # FieldDescriptor.adif?, OperatorDescriptor.operand doc
packages/rules-engine/src/registry/{fields,operators,patterns,dimensions,tiebreaks}.ts  # the docs
packages/rules-engine/src/docs/                   # new
├── coverage.ts      # lists every undescribed node / entry (by path)
├── vocabulary.ts    # registry@1.json
├── reference.ts     # reference@1.json model (sections, settings, examples from presets)
├── markdown.ts      # model → docs/rules-reference.md
└── docs.test.ts
scripts/gen-schema.ts                              # writes all generated files (one command)
scripts/ops/generated-docs.node.test.ts            # files on disk equal a fresh generation
docs/rules-for-agents.md                           # the agent guide (hand-written; links generated files)
apps/web/public/schema/                            # served copies (generated)
apps/web/public/llms.txt                           # the agent index (generated)
apps/web/src/pages/RulesReference.tsx              # /rules-reference: renders reference@1.json
apps/web/src/pages/{Playground,Help}.tsx           # links
apps/web/src/App.tsx                               # route
```

## Order

1. **Tests first:** coverage (fails: 4 described), the generator's determinism, and the staleness
   check.
2. **Describe:** spec.ts nodes, then the registry metadata (ADIF source on fields, operand docs on
   operators, tie-break docs).
3. **The generators:** vocabulary, the reference model, Markdown, the schema examples; the
   `gen:schema` command writes everything.
4. **The agent guide and `llms.txt`.**
5. **The site:** the `/rules-reference` page, links from the playground and help, public files.
6. **Checks:** unit tests, the e2e addresses, the 019 checklist on the new page, full CI.
7. **Trial (SC-002/003):** an agent (a subagent given only `llms.txt` and the files) writes three
   schemes; each is validated with `npm run contest -- validate`. The result goes in the spec's
   notes.
8. **Commit, push and deploy.**

## Risks

- **Description quality:** about 150 descriptions written fast could be vague. Mitigation:
  - each description names what the setting changes in scoring;
  - examples come from real presets;
  - the agent trial (step 7) exposes gaps.
- **The spec's description fields grow the engine bundle:** the strings ship in the browser bundle
  (the playground uses the engine). Estimate +15 KB gzipped; check the 150 KB budget (it's
  measured on the largest chunk; the engine is already in its own chunk).
- **Schema validation change:** adding `examples` or descriptions must not change what validates.
  The existing schema tests plus every preset revalidated guard this.
