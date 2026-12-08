/** 004 T020 (FR-016, research R8): entry eligibility from the lists alone, in the rules page's words. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkDeclarationChange, checkEntry, describeEntrantPredicate } from '../../src/index.js';
import type { Contest, RefData } from '../../src/index.js';
import { entrant, loadFixture } from '../helpers/fixtures.js';

const wae2027 = JSON.parse(readFileSync(new URL('../../../../contests/presets/wae-2027.json', import.meta.url), 'utf8')) as Contest;
const lists: RefData['lists'] = {
  members: { name: 'members', version: 'members@1', entries: [{ value: 'M1DST' }, { value: 'G4OED' }] },
  invited: {
    name: 'invited',
    version: 'invited@1',
    entries: [
      { value: 'M0ANA', group: 'ANDOVER' },
      { value: 'M0SWA', group: 'SWINDON' },
    ],
  },
};

describe('checkEntry', () => {
  it('anyone may enter an open contest', () => {
    const anyone = loadFixture('wae-core').contest;
    expect(anyone.entry.entrants).toBe('anyone');
    expect(checkEntry(anyone, entrant('G9ZZZ'), {})).toEqual({ eligible: true });
  });

  it('WAE 2027: members and invited clubs are eligible; others are refused with the rule', () => {
    expect(checkEntry(wae2027, entrant('M1DST'), lists)).toEqual({ eligible: true });
    expect(checkEntry(wae2027, entrant('M0ANA', { group: 'ANDOVER' }), lists)).toEqual({ eligible: true });
    const refused = checkEntry(wae2027, entrant('G9ZZZ'), lists);
    expect(refused).toEqual({ eligible: false, rule: describeEntrantPredicate(wae2027.entry.entrants, { contest: wae2027 } as never) });
    expect(refused.eligible === false && refused.rule).toBe('your callsign is on the members or invited list');
  });

  it('needs no country table: the lists are all it reads', () => {
    expect(() => checkEntry(wae2027, entrant('M1DST'), lists)).not.toThrow();
    expect(checkEntry(wae2027, entrant('M1DST'), {})).toMatchObject({ eligible: false });
  });

  it('honours validity dates as "now" membership through the entrant’s own lists', () => {
    expect(checkEntry(wae2027, entrant('G3OLD', { lists: ['members'] }), {})).toEqual({ eligible: true });
  });
});

describe('checkDeclarationChange accepts a Contest', () => {
  it('checks options and the lock without compiling', () => {
    const declared: Contest = {
      ...wae2027,
      entry: { ...wae2027.entry, declarations: [{ id: 'power', label: 'Power category', options: ['10W', '100W'], lock: 'on-first-upload' }] },
    };
    expect(checkDeclarationChange(declared, entrant('G0TST'), { power: '5W' }).map((i) => i.code)).toEqual(['DECLARATION_UNKNOWN_OPTION']);
    expect(
      checkDeclarationChange(declared, entrant('G0TST', { declarations: { power: '10W' }, firstUploadAt: 1 }), { power: '100W' }).map((i) => i.code),
    ).toEqual(['DECLARATION_LOCKED']);
  });
});
