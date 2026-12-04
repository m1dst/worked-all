/**
 * 012 T017 (FR-010, SC-007): the scheme-library guide has an entry for every scheme-library preset,
 * naming the log fields it needs, and WORKED_ALL_SPEC §6 points each idea to its preset.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const guide = readFileSync('docs/scheme-library.md', 'utf8');
const spec = readFileSync('WORKED_ALL_SPEC.md', 'utf8');
const LIBRARY = [
  'parks-peaks-2028',
  'parks-2028',
  'summits-2028',
  'kilometre-2028',
  'fields-2028',
  'zones-2028',
  'satellites-2028',
  'special-events-2028',
  'net-ladder-2028',
  'alphabet-2028',
];

/** The guide's section for a preset: from its heading to the next one. */
const section = (id: string) => {
  const start = guide.indexOf(`(\`${id}\`)`);
  if (start < 0) return '';
  const next = guide.indexOf('\n## ', start);
  return guide.slice(start, next < 0 ? undefined : next);
};

describe('the scheme-library guide', () => {
  for (const id of LIBRARY)
    it(`${id}: an entry with its log fields, caveats and differences, and a pointer from WORKED_ALL_SPEC §6`, () => {
      const s = section(id);
      expect(s, id).not.toBe('');
      for (const part of ['**Rewards:**', '**Log fields:**', '**Caveats:**', '**Differs from the idea']) expect(s, `${id} ${part}`).toContain(part);
      expect(readFileSync(`contests/presets/${id}.json`, 'utf8')).toContain(`"id": "${id}"`);
      expect(spec, `§6 points to ${id}`).toContain(`\`${id}\``);
    });

  it('names the ADIF fields the data-hungry schemes need', () => {
    expect(section('parks-2028')).toContain('`POTA_REF`');
    expect(section('summits-2028')).toContain('`SOTA_REF`');
    // 016: hunting and activating fields.
    for (const f of ['`POTA_REF`', '`WWFF_REF`', '`SOTA_REF`', '`MY_POTA_REF`']) expect(section('parks-peaks-2028'), f).toContain(f);
    // 016: the halves point to the whole scheme.
    for (const id of ['parks-2028', 'summits-2028']) expect(section(id), id).toContain('`parks-peaks-2028`');
    expect(section('kilometre-2028')).toMatch(/`GRIDSQUARE`[\s\S]*`MY_GRIDSQUARE`/);
    expect(section('fields-2028')).toContain('`GRIDSQUARE`');
    expect(section('satellites-2028')).toMatch(/`PROP_MODE`[\s\S]*`SAT_NAME`/);
  });
});
