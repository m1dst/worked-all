/**
 * 004 T082 (SC-005, FR-016): for every preset and WAE 2027, `checkEntry` decides eligibility for a
 * fixed set of test entrants exactly as the generated rules page's "Who can enter" sentence says.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkEntry, compileContest, renderRules } from '../../src/index.js';
import type { Contest, RefData } from '../../src/index.js';
import { entrant, loadRef, shippedLists } from '../helpers/fixtures.js';

const SHIPPED = shippedLists().map((t) => {
  const l = JSON.parse(t) as { name: string; version: number; entries: { value: string; group?: string }[] };
  return {
    name: l.name,
    version: `${l.name}@${l.version}`,
    entries: l.entries.map((e) => (e.group ? { value: e.value, group: e.group } : { value: e.value })),
  };
});

const DIR = new URL('../../../../contests/presets/', import.meta.url);
const presets = readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8')) as Contest);

function listsIn(p: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(p)) p.forEach((x) => listsIn(x, out));
  else if (p && typeof p === 'object')
    for (const [k, v] of Object.entries(p)) {
      if (k === 'inList' && typeof v === 'string') out.add(v);
      else listsIn(v, out);
    }
  return out;
}

describe.each(presets.map((c) => [c.id, c] as const))('%s', (_id, contest) => {
  const names = [...listsIn(contest.entry.entrants)];
  const lists: RefData['lists'] = Object.fromEntries(names.map((n) => [n, { name: n, version: `${n}@1`, entries: [{ value: 'M1MEM', group: 'TESTCLUB' }] }]));
  // The rules page, rendered with the presets' own reference data plus these lists.
  const ref = loadRef([...SHIPPED, ...Object.values(lists)]);
  for (const [n, snap] of Object.entries(lists)) ref.lists[n] = snap;
  const who = renderRules(compileContest(contest, ref)).sections.find((s) => s.id === 'who-can-enter')!;
  const sentence = JSON.stringify(who.blocks).match(/(Anyone may enter\.|You can enter if [^"]+?\.)/)![1]!;

  it('a member of every list the rule names is eligible', () => {
    expect(checkEntry(contest, entrant('M1MEM', { group: 'TESTCLUB' }), lists)).toEqual({ eligible: true });
  });

  it('someone on no list is refused with exactly the rules page’s words (or admitted when anyone may enter)', () => {
    const r = checkEntry(contest, entrant('G9OUT'), lists);
    if (sentence === 'Anyone may enter.') expect(r).toEqual({ eligible: true });
    else expect(r.eligible === false && `You can enter if ${r.rule}.`).toBe(sentence);
  });
});

it('covers all 27 presets', () => {
  expect(presets).toHaveLength(27); // 023: scrabble-2026, scrabble-template
});
