/**
 * RFC 4180 CSV (research R5). Quoted fields may contain commas, quotes ("") and newlines; CRLF
 * or LF line ends; a leading byte-order mark is dropped. Bounded: the membership sheet is read
 * by a scheduled Worker step, so size and row limits are enforced before any work is done.
 */
import type { CsvTable } from './types.js';

export type CsvErrorCode = 'too-large' | 'too-many-rows' | 'malformed';

export class CsvError extends Error {
  constructor(
    readonly code: CsvErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'CsvError';
  }
}

const BOM = String.fromCharCode(0xfeff);
/** Characters that end an unquoted run. */
const SPECIAL = /[,"\r\n]/g;

export interface CsvOptions {
  /** Default 1,000,000 bytes (UTF-8). */
  maxBytes?: number;
  /** Data rows, header excluded. Default 5,000. */
  maxRows?: number;
}

export function parseCsv(text: string, opts: CsvOptions = {}): CsvTable {
  const maxBytes = opts.maxBytes ?? 1_000_000;
  const maxRows = opts.maxRows ?? 5_000;
  // Cheap upper bound first: a UTF-16 unit is at most 3 UTF-8 bytes.
  if (text.length > maxBytes || (text.length * 3 > maxBytes && new TextEncoder().encode(text).length > maxBytes)) {
    throw new CsvError('too-large', `CSV is larger than ${maxBytes} bytes`);
  }
  if (text.startsWith(BOM)) text = text.slice(1);

  const rows: string[][] = [];
  const starts: number[] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let rowStart = 1;
  const endRow = () => {
    row.push(field);
    rows.push(row);
    starts.push(rowStart);
    row = [];
    field = '';
    if (rows.length > maxRows + 1) throw new CsvError('too-many-rows', `CSV has more than ${maxRows} rows`);
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else {
        if (ch === '\n') line++;
        field += ch;
      }
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow();
      line++;
      rowStart = line;
    } else {
      // An unquoted run: take it up to the next delimiter in one slice.
      SPECIAL.lastIndex = i;
      const m = SPECIAL.exec(text);
      const end = m ? m.index : text.length;
      field += text.slice(i, end);
      i = end - 1;
    }
  }
  if (quoted) throw new CsvError('malformed', 'CSV ends inside a quoted field');
  if (field !== '' || row.length > 0) endRow();

  const [header = [], ...body] = rows;
  // Blank lines (a single empty field) are not data; each data row keeps the line it starts on.
  const keep = body.map((r, i) => ({ r, line: starts[i + 1]! })).filter(({ r }) => !(r.length === 1 && r[0] === ''));
  return { header, rows: keep.map((k) => k.r), lines: keep.map((k) => k.line) };
}

/** Rows as objects keyed by header name (missing trailing cells become ''). */
export function csvRecords(t: CsvTable): Record<string, string>[] {
  return t.rows.map((r) => Object.fromEntries(t.header.map((h, i) => [h, r[i] ?? ''])));
}
