# Quickstart: validating 022

```sh
npm run gen:schema                 # writes every generated file
git diff --stat                    # nothing changes on a second run
npx vitest run --project rules-engine packages/rules-engine/src/docs   # coverage: 0 undescribed
npx vitest run --project admin-node scripts/ops/generated-docs.node.test.ts   # files match
npm run contest -- validate contests/presets/*.json                     # every preset still valid
```

Open `docs/rules-reference.md`: every section has a description, a settings table and an example.

On a local site (`npm run dev`):
- `/llms.txt`, `/schema/contest@1.schema.json`, `/schema/registry@1.json`,
  `/schema/reference@1.json` and `/schema/rules-for-agents.md` answer;
- `/rules-reference` renders the reference;
- the playground and help page link to them.

**Agent trial (SC-003):** give an assistant only `llms.txt` and the files it links to. Ask for:
1. counties once each, 100 W only;
2. Swindon parishes, 3 points direct and 1 through a repeater;
3. European countries per mode group, with the best 3 bands.

Validate each with `npm run contest -- validate`.
