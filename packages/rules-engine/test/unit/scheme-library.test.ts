/**
 * 012 T005, T006, T013: what the scheme-library fixtures can't show on their own. Completion
 * bonuses, shown with a small set of the same rule shape; the fields set; and the explanations of
 * contacts dropped for missing data, which name what is missing.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, explainQso, mapQso, reduceBoard, validateContest, winnersOf, type Contest } from '../../src/index.js';
import { entrant, loadRef, q, REPO } from '../helpers/fixtures.js';

const preset = (id: string) => JSON.parse(readFileSync(new URL(`contests/presets/${id}.json`, REPO), 'utf8')) as Contest;
const ref = loadRef([{ name: 'members', version: '1', entries: [{ value: 'G0TST' }] }]);
const me = entrant('G0TST', { lists: ['members'] });

function compiled(doc: Contest) {
  const v = validateContest(doc);
  if (!v.ok) throw new Error(JSON.stringify(v.errors));
  return compileContest(v.contest as Contest, ref);
}
const score = (doc: Contest, log: ReturnType<typeof q>[]) => {
  const cc = compiled(doc);
  return reduceBoard(cc, 'overall', winnersOf(log.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), me))).values(), me);
};
const at = (d: number) => `2028-03-${String(d).padStart(2, '0')} 10:00`;

describe('completion bonuses (the preset rule, a small set)', () => {
  it('Zones: "All 40 zones" per band fires when every zone in the set is worked on that band', () => {
    const doc = { ...preset('zones-2028'), entity: { ...preset('zones-2028').entity, validSet: { values: [14, 15] } } } as Contest;
    const part = score(doc, [q('DL1AAA', at(1), '20m', 'CW'), q('I1AAA', at(2), '40m', 'CW')]);
    expect(part.bonuses).toEqual([]);
    const full = score(doc, [q('DL1AAA', at(1), '20m', 'CW'), q('I1AAA', at(2), '40m', 'CW'), q('OE1AAA', at(3), '20m', 'CW')]);
    expect(full.bonuses).toMatchObject([{ label: 'All 40 zones (20m)', points: 50 }]);
    expect(full.total).toBe(3 + 50);
  });

  it('Fields: the set is exactly the 324 fields AA to RR', () => {
    const vs = preset('fields-2028').entity.validSet as { values: string[] };
    expect(vs.values).toHaveLength(324);
    expect(new Set(vs.values).size).toBe(324);
    expect(vs.values.every((x) => /^[A-R]{2}$/.test(x))).toBe(true);
    expect([vs.values[0], vs.values.at(-1)]).toEqual(['AA', 'RR']);
  });

  it('Fields: "All 324 fields" fires when every field in the set is worked, and not before', () => {
    const doc = { ...preset('fields-2028'), entity: { ...preset('fields-2028').entity, validSet: { values: ['IO', 'JN', 'JO', 'FN'] } } } as Contest;
    const log = [
      q('G4AAA', at(1), '2m', 'FM', { grid: 'IO91' }),
      q('F5AAA', at(2), '20m', 'SSB', { grid: 'JN18' }),
      q('DL1AAA', at(3), '20m', 'SSB', { grid: 'JO31' }),
    ];
    expect(score(doc, log).bonuses).toEqual([]);
    const full = score(doc, [...log, q('K1AAA', at(4), '20m', 'CW', { grid: 'FN42' })]);
    expect(full.bonuses).toMatchObject([{ label: 'All 324 fields', points: 100 }]);
    expect(full.total).toBe(4 + 100);
  });
});

describe('contacts dropped for missing data say what is missing', () => {
  const why = (id: string, eq: ReturnType<typeof q>) => {
    const cc = compiled(preset(id));
    const ex = explainQso(cc, enrichQso(cc, eq), me)[0]!;
    expect(ex.code).not.toBe('COUNTED');
    return ex.message;
  };

  it('Kilometre Club: no locator', () => {
    expect(why('kilometre-2028', q('JA1AAA', at(5), '20m', 'SSB', { grid: 'PM95' }))).toMatch(/your own locator/);
    expect(why('kilometre-2028', q('JA1AAA', at(5), '20m', 'SSB', { myGrid: 'IO91' }))).toMatch(/locator/);
  });
  it('Fields: no locator', () => {
    expect(why('fields-2028', q('PY2AAA', at(5), '20m', 'SSB'))).toMatch(/Maidenhead field|locator/);
  });
  it('Satellites: no satellite name', () => {
    expect(why('satellites-2028', q('I1AAA', at(5), '2m', 'FM', { propMode: 'SAT' }))).toMatch(/satellite/);
  });
  it('Parks and Summits: no reference', () => {
    expect(why('parks-2028', q('G4CCC', at(5), '20m', 'SSB'))).toMatch(/park reference/);
    expect(why('summits-2028', q('G4CCC', at(5), '20m', 'SSB'))).toMatch(/summit reference/);
  });
});
