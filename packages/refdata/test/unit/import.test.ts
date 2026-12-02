/** 003 T047: replacing one invited club's entries (FR-017). */
import { describe, expect, it } from 'vitest';
import { planImport } from '../../src/sync.js';
import type { OpenPeriod } from '../../src/types.js';

const NOW = 1_000;
let id = 1;
const open = (value: string, grp: string): OpenPeriod => ({ id: id++, value, grp, validFrom: 0 });

describe('planImport', () => {
  const current = [
    open('G4SWA', 'SWINDON'),
    open('G4SWB', 'SWINDON'),
    open('G4SWC', 'SWINDON'),
    open('G4SW4', 'SWINDON'),
    open('G4SW5', 'SWINDON'),
    open('M0ANA', 'ANDOVER'),
    open('M0ANB', 'ANDOVER'),
  ];

  it("opens new values with the group and closes that group's missing ones, leaving other groups alone", () => {
    const p = planImport({ group: 'SWINDON', values: ['G4SWA', 'G4SWB', 'G4SWC', 'G4SW4', 'G4SW6'], open: current, overrides: [], now: NOW, by: 'import:1' });
    expect(p.open).toEqual([{ value: 'G4SW6', grp: 'SWINDON', validFrom: NOW, openedBy: 'import:1' }]);
    expect(p.close.map((c) => [c.value, c.grp])).toEqual([['G4SW5', 'SWINDON']]);
    expect(p.held).toBeUndefined();
  });

  it('gives a callsign in two clubs one period per club', () => {
    const p = planImport({ group: 'ANDOVER', values: ['M0ANA', 'M0ANB', 'G4SWA'], open: current, overrides: [], now: NOW, by: 'import:2' });
    expect(p.open).toEqual([{ value: 'G4SWA', grp: 'ANDOVER', validFrom: NOW, openedBy: 'import:2' }]);
    expect(p.close).toEqual([]);
  });

  it("holds when more than a fifth of that club's entries would go, whatever the size of other clubs", () => {
    // Andover: 2 entries; dropping one is 50%.
    expect(planImport({ group: 'ANDOVER', values: ['M0ANA'], open: current, overrides: [], now: NOW, by: 'import:3' }).held).toBe('too-many-removals');
  });
});
