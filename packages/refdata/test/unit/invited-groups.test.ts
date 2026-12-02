/**
 * 003 T049: invited clubs' groups reach the engine. An entrant's group comes from the first list
 * named by the contest's entry rule that holds the callsign with a group; members' entries have
 * no group, so an invited club's group applies to a callsign on both lists (US3 scenario 2).
 */
import { readFileSync } from 'node:fs';
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { compileContest, isOnBoard, type Contest, type RefData } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import { assembleRefData } from '../../src/assemble.js';
import { entrantContext } from '../../src/entrant.js';
import { snapshotAt } from '../../src/snapshot.js';
import type { Period } from '../../src/types.js';

const wae = JSON.parse(readFileSync(new URL('../../../../contests/presets/wae-2027.json', import.meta.url), 'utf8')) as Contest;
const cty = parseCountryFile(readFileSync(new URL('../fixtures/cty-older.dat', import.meta.url), 'utf8'), { source: 'test' });
const period = (list: string, value: string, grp = ''): Period => ({
  list,
  value,
  grp,
  validFrom: 0,
  validTo: null,
  openedRev: 1,
  closedRev: null,
  openedBy: 't',
  closedBy: null,
});

const members = snapshotAt('members', [period('members', 'G0AAA'), period('members', 'G0BBB')], 1);
const invited = snapshotAt('invited', [period('invited', 'G4SWI', 'SWINDON'), period('invited', 'G0BBB', 'SWINDON'), period('invited', 'M0AND', 'ANDOVER')], 1);
const ref: RefData = assembleRefData({ countryTable: cty, countryVersion: '2026-11-30', lists: [members, invited] });
const AT = Date.UTC(2027, 2, 1) / 1000;

describe('entrant groups from invited lists', () => {
  const cc = compileContest(wae, ref);
  const ctx = (call: string) => ({
    entrantId: call,
    callsign: call,
    aliases: [],
    swl: false,
    declarations: {},
    firstUploadAt: null,
    ...entrantContext(wae, ref, call, AT),
  });

  it('tags each invited callsign with its club', () => {
    expect(entrantContext(wae, ref, 'G4SWI', AT)).toEqual({ group: 'SWINDON', lists: ['invited'] });
    expect(entrantContext(wae, ref, 'M0AND', AT)).toEqual({ group: 'ANDOVER', lists: ['invited'] });
    expect(entrantContext(wae, ref, 'G0AAA', AT)).toEqual({ group: null, lists: ['members'] });
    expect(entrantContext(wae, ref, 'G0BBB', AT)).toEqual({ group: 'SWINDON', lists: ['invited', 'members'] });
  });

  it("puts exactly each club's entrants on its leaderboard", () => {
    const calls = ['G0AAA', 'G0BBB', 'G4SWI', 'M0AND', 'DL1XYZ'];
    expect(calls.filter((c) => isOnBoard(cc, 'swindon', ctx(c)))).toEqual(['G0BBB', 'G4SWI']);
    expect(calls.filter((c) => isOnBoard(cc, 'andover', ctx(c)))).toEqual(['M0AND']);
    expect(calls.filter((c) => isOnBoard(cc, 'overall', ctx(c)))).toEqual(['G0AAA', 'G0BBB', 'G4SWI', 'M0AND']);
  });
});
