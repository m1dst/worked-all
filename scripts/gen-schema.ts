/** Writes contests/schema/contest@1.schema.json from the engine registry (002 T032). */
import { writeFileSync } from 'node:fs';
import { contestJsonSchema } from '../packages/rules-engine/src/schema/json-schema.js';

const SCHEMA_PATH = 'contests/schema/contest@1.schema.json';
writeFileSync(SCHEMA_PATH, JSON.stringify(contestJsonSchema(), null, 2) + '\n');
console.log(`wrote ${SCHEMA_PATH}`);
