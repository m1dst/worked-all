/** 003 T017: RFC 4180 CSV with limits. */
import { describe, expect, it } from 'vitest';
import { CsvError, csvRecords, parseCsv } from '../../src/csv.js';

describe('parseCsv', () => {
  it('reads a header and rows, with CRLF or LF line ends', () => {
    expect(parseCsv('Callsign,Name\r\nG0ABC,Ann\r\nM0XYZ,Bob\r\n')).toEqual({
      header: ['Callsign', 'Name'],
      rows: [
        ['G0ABC', 'Ann'],
        ['M0XYZ', 'Bob'],
      ],
      lines: [2, 3],
    });
    expect(parseCsv('a,b\n1,2')).toEqual({ header: ['a', 'b'], rows: [['1', '2']], lines: [2] });
  });

  it('handles quoted fields with commas, doubled quotes and newlines', () => {
    const t = parseCsv('Callsign,Notes\nG0ABC,"Smith, J ""Jim""\nline two"\n');
    expect(t.rows).toEqual([['G0ABC', 'Smith, J "Jim"\nline two']]);
  });

  it('records the line each data row starts on, counting blank lines and quoted newlines', () => {
    expect(parseCsv('Callsign,Notes\nG0AAA,x\n\nG0BBB,"two\nlines"\nG0CCC,y\n').lines).toEqual([2, 4, 6]);
  });

  it('drops a byte-order mark and blank lines', () => {
    const bom = String.fromCharCode(0xfeff);
    expect(parseCsv(`${bom}Callsign\nG0ABC\n\n\nM0XYZ\n`)).toEqual({ header: ['Callsign'], rows: [['G0ABC'], ['M0XYZ']], lines: [2, 5] });
  });

  it('returns an empty table for empty text', () => {
    expect(parseCsv('')).toEqual({ header: [], rows: [], lines: [] });
  });

  it('refuses text over the byte limit, counting UTF-8 bytes', () => {
    expect(() => parseCsv('x'.repeat(101), { maxBytes: 100 })).toThrow(expect.objectContaining({ code: 'too-large' }));
    // 40 characters of "é" is 80 bytes.
    expect(() => parseCsv('é'.repeat(40), { maxBytes: 79 })).toThrow(CsvError);
    expect(parseCsv('é'.repeat(40), { maxBytes: 80 }).header).toEqual(['é'.repeat(40)]);
  });

  it('refuses more data rows than the limit', () => {
    const text = `Callsign\n${Array.from({ length: 6 }, (_, i) => `G${i}ABC`).join('\n')}\n`;
    expect(() => parseCsv(text, { maxRows: 5 })).toThrow(expect.objectContaining({ code: 'too-many-rows' }));
    expect(parseCsv(text, { maxRows: 6 }).rows).toHaveLength(6);
  });

  it('refuses a file that ends inside a quoted field', () => {
    expect(() => parseCsv('Callsign\n"G0ABC\n')).toThrow(expect.objectContaining({ code: 'malformed' }));
  });

  it('has defaults of 1 MB and 5,000 rows', () => {
    expect(() => parseCsv(`Callsign\n${'G0ABC\n'.repeat(5_001)}`)).toThrow(expect.objectContaining({ code: 'too-many-rows' }));
    expect(() => parseCsv('x'.repeat(1_000_001))).toThrow(expect.objectContaining({ code: 'too-large' }));
  });
});

describe('csvRecords', () => {
  it('keys rows by header and fills missing trailing cells', () => {
    expect(csvRecords(parseCsv('a,b,c\n1,2\n'))).toEqual([{ a: '1', b: '2', c: '' }]);
  });
});
