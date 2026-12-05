/**
 * `npm run gen:schema` (002 T032; 022): writes every file generated from the rules engine and the
 * presets. Never edit these by hand: scripts/ops/generated-docs.node.test.ts fails when any differs.
 *
 * - contests/schema/contest@1.schema.json  the JSON Schema, with descriptions and examples
 * - contests/schema/registry@1.json        the vocabulary (fields, operators, patterns, …)
 * - docs/rules-reference.md                the rules reference
 * - apps/web/public/schema/…               the copies each site serves, and its reference model
 * - apps/web/public/llms.txt               the index for AI assistants
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { generatedFiles } from './lib/generated-docs.js';

for (const [path, text] of Object.entries(generatedFiles())) {
  mkdirSync(dirname(path), { recursive: true });
  let old: string | null = null;
  try {
    old = readFileSync(path, 'utf8');
  } catch {
    /* new file */
  }
  if (old === text) continue;
  writeFileSync(path, text);
  console.log(`wrote ${path}`);
}
