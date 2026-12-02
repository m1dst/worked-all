/**
 * Reading callsigns from a membership sheet (research R5, R6; FR-011, FR-012). Only the named
 * column is read. Values are validated with radio-kit's relaxed callsign rules: no base callsign
 * means rejected (e.g. MOIEP with a letter O); designators are removed (G4AJA/M0PBZ → G4AJA).
 */
import { baseCallsign, normalizeCallsign } from '@sdarc/radio-kit/ham';
import { RefdataError } from './errors.js';
import type { CsvTable } from './types.js';

export interface CallsignColumn {
  /** Unique base callsigns, sorted. */
  values: string[];
  rejected: { row: number; value: string; reason: 'invalid-callsign' | 'empty' }[];
  normalised: { row: number; from: string; to: string }[];
}

/** A rejected value is echoed in reports only when it looks like an attempt at a callsign, never free text (constitution VII). */
const CALLSIGN_LIKE = /^[A-Z0-9/]{3,20}$/;

export function validateCallsign(input: string): { base: string; normalised: string } | null {
  const normalised = normalizeCallsign(input);
  const base = normalised ? baseCallsign(normalised) : null;
  return base ? { base, normalised } : null;
}

/** `lineOffset` adjusts reported rows, e.g. -1 when a header line was added to a plain list. */
export function readCallsignColumn(t: CsvTable, column: string, lineOffset = 0): CallsignColumn {
  const want = column.trim().toLowerCase();
  const idx = t.header.findIndex((h) => h.trim().toLowerCase() === want);
  if (idx < 0) throw new RefdataError('REFDATA_COLUMN_MISSING', `The sheet has no "${column}" column.`);
  const values = new Set<string>();
  const out: CallsignColumn = { values: [], rejected: [], normalised: [] };
  t.rows.forEach((r, i) => {
    const row = (t.lines?.[i] ?? i + 2) + lineOffset; // the sheet's own row number (the header is row 1)
    const raw = (r[idx] ?? '').trim();
    if (raw === '') {
      out.rejected.push({ row, value: '', reason: 'empty' });
      return;
    }
    const v = validateCallsign(raw);
    if (!v) {
      const upper = raw.toUpperCase();
      out.rejected.push({ row, value: CALLSIGN_LIKE.test(upper) ? upper : '(not a callsign)', reason: 'invalid-callsign' });
      return;
    }
    if (v.base !== v.normalised) out.normalised.push({ row, from: v.normalised, to: v.base });
    values.add(v.base);
  });
  out.values = [...values].sort();
  return out;
}
