/** 002 T032: the committed JSON Schema is generated from the registry and must not be stale. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contestJsonSchema } from '../../src/schema/json-schema.js';
import { REPO } from '../helpers/fixtures.js';

describe('contest@1 JSON Schema', () => {
  it('matches the committed file (run `npm run gen:schema` after changing the vocabulary)', () => {
    const committed = JSON.parse(readFileSync(new URL('contests/schema/contest@1.schema.json', REPO), 'utf8'));
    expect(committed).toEqual(JSON.parse(JSON.stringify(contestJsonSchema())));
  });
  it('describes every field and operator', () => {
    const s = contestJsonSchema() as {
      $defs: {
        predicate: { anyOf: Array<{ properties?: Record<string, { $ref?: string; description?: string }> }> };
        condition: { properties: Record<string, unknown> };
      };
    };
    const fields = s.$defs.predicate.anyOf[3]!.properties!;
    expect(Object.keys(fields)).toEqual(expect.arrayContaining(['continent', 'country', 'distanceKm', 'band']));
    // 022: each field refers to one shared condition definition, which lists every operator.
    expect(fields.band).toEqual({ $ref: '#/$defs/condition', description: 'the band' });
    expect(Object.keys(s.$defs.condition.properties)).toEqual(expect.arrayContaining(['eq', 'in', 'inList', 'matches']));
  });
});
