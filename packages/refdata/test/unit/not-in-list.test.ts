/**
 * A list named only by `notInList` is a list the contest uses: its membership is loaded, so the
 * rule can refuse a listed entrant. Its entries never give the entrant a group.
 */
import { readFileSync } from 'node:fs';
import type { Contest, RefData } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import { listsUsed } from '../../src/contest.js';
import { entrantContext } from '../../src/entrant.js';

const wae = JSON.parse(readFileSync(new URL('../../../../contests/presets/wae-2027.json', import.meta.url), 'utf8')) as Contest;
const notMembers = { ...wae, entry: { ...wae.entry, entrants: { callsign: { notInList: 'members' } } } } as Contest;
const lists: RefData['lists'] = {
  members: { name: 'members', version: 'live', entries: [{ value: 'G0AAA', group: 'CLUB' }] },
};
const ref = { lists, countryVersion: '', countryTable: undefined as never } satisfies RefData;

describe('notInList', () => {
  it('counts as a list the contest uses', () => {
    expect(listsUsed(notMembers)).toEqual(['members']);
    expect(listsUsed(wae)).toEqual(['invited', 'members']);
  });

  it("reports the entrant's membership, without taking a group from the excluding list", () => {
    expect(entrantContext(notMembers, ref, 'G0AAA', 0)).toEqual({ group: null, lists: ['members'] });
    expect(entrantContext(notMembers, ref, 'G0ZZZ', 0)).toEqual({ group: null, lists: [] });
  });
});
