/**
 * 022: every generated documentation file, by path, as text. Used by `npm run gen:schema` to write
 * them and by generated-docs.node.test.ts to check the committed copies.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contestJsonSchema, secretsJsonSchema } from '../../packages/rules-engine/src/schema/json-schema.js';
import { referenceMarkdown } from '../../packages/rules-engine/src/docs/markdown.js';
import { referenceModel } from '../../packages/rules-engine/src/docs/reference.js';
import { vocabulary } from '../../packages/rules-engine/src/docs/vocabulary.js';

const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

function presets(dir = 'contests/presets'): Record<string, Record<string, unknown>> {
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => [f.replace(/\.json$/, ''), JSON.parse(readFileSync(join(dir, f), 'utf8')) as Record<string, unknown>]),
  );
}

export const LLMS_TXT = `# Worked All contest rules

> Worked All scores amateur-radio club award schemes from JSON contest files (worked-all/contest@1). These documents describe the format so people and AI assistants can write and check contests. They describe the software, not any club's contests.

## Start here

- [Agent guide](/schema/rules-for-agents.md): how to write, validate, preview and publish a contest file, and which preset to start from
- [Rules reference](/rules-reference): every setting explained, with examples from real schemes

## Machine-readable

- [Contest schema](/schema/contest@1.schema.json): JSON Schema (draft 2020-12) for contest files, with descriptions and examples
- [Vocabulary](/schema/registry@1.json): every field, operator, callsign pattern, classification, score kind, bonus kind and tie-break
- [Reference model](/schema/reference@1.json): the rules reference as structured data
- [List schema](/schema/list@1.schema.json): reference lists such as counties and parishes
- [Secret bonuses schema](/schema/secret-bonuses@1.schema.json): the private file of secret bonus rules for a contest with secretBonuses (never published before its reveal)

## Try it

- [Rules playground](/playground): edit a contest, see its rules page, and score logs in your browser
`;

export function generatedFiles(): Record<string, string> {
  const schema = json(contestJsonSchema());
  const secrets = json(secretsJsonSchema());
  const vocab = vocabulary();
  const model = referenceModel(presets());
  const list = readFileSync('contests/schema/list@1.schema.json', 'utf8');
  const guide = readFileSync('docs/rules-for-agents.md', 'utf8');
  return {
    'contests/schema/contest@1.schema.json': schema,
    'contests/schema/registry@1.json': json(vocab),
    'contests/schema/secret-bonuses@1.schema.json': secrets,
    'docs/rules-reference.md': referenceMarkdown(model, vocab),
    'apps/web/public/schema/contest@1.schema.json': schema,
    'apps/web/public/schema/list@1.schema.json': list,
    'apps/web/public/schema/registry@1.json': json(vocab),
    'apps/web/public/schema/secret-bonuses@1.schema.json': secrets,
    'apps/web/public/schema/reference@1.json': json(model),
    'apps/web/public/schema/rules-for-agents.md': guide,
    'apps/web/public/llms.txt': LLMS_TXT,
  };
}
