# Publishing contract (022)

## Public addresses (every installation, no sign-in, static)

| Address | What | Type |
|---|---|---|
| `/llms.txt` | the agent index | `text/plain` |
| `/schema/contest@1.schema.json` | JSON Schema for contest files (with descriptions and examples) | JSON |
| `/schema/list@1.schema.json` | JSON Schema for list files | JSON |
| `/schema/registry@1.json` | the vocabulary | JSON |
| `/schema/reference@1.json` | the reference model | JSON |
| `/schema/rules-for-agents.md` | the agent guide | `text/markdown` |
| `/rules-reference` | the reference as a site page | HTML (the SPA route) |

## `llms.txt` (generated)

```text
# Worked All contest rules

> Worked All scores amateur-radio club award schemes from JSON contest files (worked-all/contest@1). These documents describe the format so people and AI assistants can write and check contests.

## Start here
- [Agent guide](/schema/rules-for-agents.md): how to write, validate, preview and publish a contest file
- [Rules reference](/rules-reference): every setting explained, with examples

## Machine-readable
- [Contest schema](/schema/contest@1.schema.json): JSON Schema (draft 2020-12) with descriptions
- [Vocabulary](/schema/registry@1.json): fields, operators, patterns, dimensions, totals, bonuses, tie-breaks
- [Reference model](/schema/reference@1.json): the reference as structured data
- [List schema](/schema/list@1.schema.json): reference lists (counties, parishes, …)

## Examples
- [Rules playground](/playground): edit a contest and score logs in your browser
```

## Links

- The playground page links to the "Rules reference" and the "Contest schema (JSON)".
- The help page has a "Writing contest rules" section linking to the reference, `llms.txt` and the
  agent guide.
