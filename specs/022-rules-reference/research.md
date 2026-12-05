# Research: Rules reference

## R1. Where the descriptions live

- **Decision:**
  - the `description` (and optional `examples`) of every setting goes on its node in
    `schema/spec.ts`, which already feeds both the validator and the JSON Schema;
  - vocabulary docs go on the registry descriptors:
    - fields: the existing `label`, plus a new `adif` (the ADIF field it comes from, or "derived");
    - operators: a new `operand: { type, description }`, beside the existing `example` and `describe`;
    - patterns: the existing `describe` and `examples`;
    - dimensions: the existing `label`;
    - tie-breaks: a new `TIE_BREAK_DOCS` map;
    - total and bonus kinds: the descriptions on their tagged variants in spec.ts.
- **Rationale:** spec.ts says "described once … so they cannot drift apart". Putting the words there
  keeps one source (constitution VI).
- **Alternatives:** a separate YAML of descriptions keyed by path (rejected: it drifts, and needs
  its own consistency check); a hand-written doc (rejected: it can't be checked).

## R2. The reference model, rendered twice

- **Decision:** `docs/reference.ts` builds a JSON model, `reference@1`:
  - sections in the spec's top-level order, each holding its settings (path, description, type,
    allowed values, required, default if any) and one example taken from a named preset;
  - the vocabulary sections.

  It's rendered as `docs/rules-reference.md` (for the repository and assistants) and by the site's
  `/rules-reference` page (React, from `/schema/reference@1.json`).
- **Rationale:** one model, two renderings, with no Markdown parser in the site and no hand-kept
  copy.
- **Alternatives:** serve Markdown and render it in the browser (needs a parser); generate static
  HTML (it can't use the site's hashed CSS under the CSP).

## R3. Examples from presets

- **Decision:**
  - each section has a fixed preset to show (for example `period` from `wae-2027`, `bingo` from
    `bingo-2028`, `bonuses` from `parks-peaks-2028`);
  - the generator takes that preset's value at the section's path, pretty-prints it, and trims long
    arrays to 3 items with a `…` note;
  - a missing path fails generation, naming the preset.
- **Rationale:** real, valid examples; they stay right because they're regenerated.

## R4. The agent index and guide

- **Decision:** `llms.txt` at the site root follows the llms.txt convention: an H1, a one-line
  summary, then link lists with one-line descriptions. It's generated, with the installation's own
  address left relative.

  `docs/rules-for-agents.md` is hand-written (prose and workflow) and checked by a test: every
  command it names exists in `package.json` or the admin help, and every preset it names exists. It
  is copied to `/schema/rules-for-agents.md`.
- **Rationale:** the guide is judgement (recipes, workflow), which suits prose. Its references are
  verified mechanically.

## R5. Validation commands named in the guide

- `npm run contest -- validate <file>`: the engine's checks, giving errors with JSON paths.
- `npm run admin -- contest check <file>`: every error and warning against an installation's lists.
- `npm run admin -- contest preview <file> --logs <files>`: scores locally and writes nothing.
- `npm run admin -- contest new --from <preset> --id <id>`: start from a preset.
- The playground (`/playground`): edit, see the rules page, and score logs in the browser.

## R6. Public addresses

- **Decision:**
  - `/llms.txt`;
  - `/schema/contest@1.schema.json`, `/schema/list@1.schema.json`, `/schema/registry@1.json`,
    `/schema/reference@1.json` and `/schema/rules-for-agents.md`;
  - the page `/rules-reference`.

  All are static under Workers assets, except the page, which is the SPA route. The generator writes
  `apps/web/public/` copies.
- **Rationale:** stable and cacheable, no Worker CPU, and the same on every installation.
- **Note:** the JSON Schema's `$id` stays as it is; the served copy is identical.

## R7. Staleness and coverage tests

- **Coverage:** walks `CONTEST_SPEC` and lists every node without a description, except the
  `const` tag inside a tagged variant (its variant carries it). Same for every registry entry.
  Expected empty.
- **Staleness:** generates everything in memory and compares it with the files on disk. The failure
  names the file and says `npm run gen:schema`.
