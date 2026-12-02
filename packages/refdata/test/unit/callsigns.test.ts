/** 003 T034: reading the callsign column (US2 scenarios 1–3, FR-011, FR-012). */
import { describe, expect, it } from 'vitest';
import { readCallsignColumn, validateCallsign } from '../../src/callsigns.js';
import { parseCsv } from '../../src/csv.js';

const sheet = parseCsv(
  [
    'Name,Callsign,Email,Phone',
    'Ann Example,G0ABC,ann@example.test,01234 567890',
    'Bob Example,MOIEP,bob@example.test,',
    'Cat Example,G4AJA/M0PBZ,cat@example.test,',
    'Dan Example,m0kyb/p ,dan@example.test,',
    'Eve Example,,eve@example.test,',
    'Fay Example, g0abc ,fay@example.test,',
    'Gus Example,Gus Example,gus@example.test,',
    'Hal Example,M7NEW,hal@example.test,',
  ].join('\n'),
);

describe('readCallsignColumn', () => {
  const r = readCallsignColumn(sheet, 'Callsign');

  it('stores only unique base callsigns, sorted', () => {
    expect(r.values).toEqual(['G0ABC', 'G4AJA', 'M0KYB', 'M7NEW']);
  });

  it('rejects invalid callsigns and blanks, with the spreadsheet row number', () => {
    expect(r.rejected).toEqual([
      { row: 3, value: 'MOIEP', reason: 'invalid-callsign' },
      { row: 6, value: '', reason: 'empty' },
      { row: 8, value: '(not a callsign)', reason: 'invalid-callsign' },
    ]);
  });

  it('reports designators removed, not mere case or spacing', () => {
    expect(r.normalised).toEqual([
      { row: 4, from: 'G4AJA/M0PBZ', to: 'G4AJA' },
      { row: 5, from: 'M0KYB/P', to: 'M0KYB' },
    ]);
  });

  it('never returns anything from other columns', () => {
    expect(JSON.stringify(r)).not.toMatch(/example\.test|Example|01234/);
  });

  it('matches the column name ignoring case and surrounding spaces', () => {
    expect(readCallsignColumn(parseCsv(' CALLSIGN \nG0ABC\n'), 'Callsign').values).toEqual(['G0ABC']);
  });

  it('throws REFDATA_COLUMN_MISSING when the column is absent (e.g. renamed)', () => {
    expect(() => readCallsignColumn(parseCsv('Call sign\nG0ABC\n'), 'Callsign')).toThrow(expect.objectContaining({ code: 'REFDATA_COLUMN_MISSING' }));
  });
});

describe('validateCallsign', () => {
  it('returns the base callsign or null', () => {
    expect(validateCallsign(' g4aja/m0pbz ')).toEqual({ base: 'G4AJA', normalised: 'G4AJA/M0PBZ' });
    expect(validateCallsign('MOIEP')).toBeNull();
  });
});
