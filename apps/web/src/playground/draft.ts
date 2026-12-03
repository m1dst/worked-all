/**
 * Checking a draft's text (010 FR-002, FR-004): size, JSON, schema version, then the engine's
 * validator. The document is only ever parsed and validated, never executed (FR-019).
 */
import { CONTEST_SCHEMA, validateContest, type Contest, type Issue } from '@worked-all/rules-engine';
import { parseDocument } from './locate.js';
import { MAX_DOCUMENT_BYTES } from './sources.js';

export type Checked =
  | { kind: 'empty' }
  | { kind: 'too-big'; message: string }
  | { kind: 'not-json'; line: number; column: number; message: string }
  | { kind: 'newer'; message: string }
  | { kind: 'invalid'; doc: unknown; errors: Issue[]; warnings: Issue[] }
  | { kind: 'valid'; doc: unknown; contest: Contest; warnings: Issue[] };

export function checkDraft(text: string): Checked {
  if (!text.trim()) return { kind: 'empty' };
  if (new TextEncoder().encode(text).length > MAX_DOCUMENT_BYTES)
    return { kind: 'too-big', message: 'The document is larger than 256 KB, the most a rules document can be.' };
  const p = parseDocument(text);
  if (!p.ok) return { kind: 'not-json', line: p.line, column: p.column, message: p.message };
  const schema = (p.doc as { schema?: unknown } | null)?.schema;
  const m = typeof schema === 'string' ? /^worked-all\/contest@(\d+)$/.exec(schema) : null;
  const current = Number(/@(\d+)$/.exec(CONTEST_SCHEMA)![1]);
  if (m && Number(m[1]) > current)
    return { kind: 'newer', message: `This document needs a newer Worked All (it is ${schema}; this site reads ${CONTEST_SCHEMA}).` };
  const r = validateContest(p.doc);
  return r.ok
    ? { kind: 'valid', doc: p.doc, contest: r.contest, warnings: r.warnings }
    : { kind: 'invalid', doc: p.doc, errors: r.errors, warnings: r.warnings };
}

/** "Valid", "Valid, 2 warnings", "3 errors, 1 warning", and its symbol. */
export function statusOf(c: Checked): { symbol: '✓' | '!' | '✗'; text: string } {
  const n = (k: number, word: string) => `${k} ${word}${k === 1 ? '' : 's'}`;
  switch (c.kind) {
    case 'empty':
      return { symbol: '!', text: 'Empty: start from a preset, a contest or a file' };
    case 'valid':
      return c.warnings.length ? { symbol: '!', text: `Valid, ${n(c.warnings.length, 'warning')}` } : { symbol: '✓', text: 'Valid' };
    case 'invalid':
      return { symbol: '✗', text: [n(c.errors.length, 'error'), ...(c.warnings.length ? [n(c.warnings.length, 'warning')] : [])].join(', ') };
    case 'not-json':
      return { symbol: '✗', text: `Not JSON: line ${c.line}, column ${c.column}: ${c.message}` };
    default:
      return { symbol: '✗', text: c.message };
  }
}

/** The downloaded file (FR-015): the document two-space indented with a final newline (as typed when it isn't JSON), and its name. */
export function downloadFile(text: string): { name: string; text: string } {
  let out = text;
  let id = 'draft';
  try {
    const doc = JSON.parse(text) as { id?: unknown };
    out = `${JSON.stringify(doc, null, 2)}\n`;
    if (typeof doc.id === 'string' && doc.id) id = doc.id;
  } catch {
    /* not JSON: as typed */
  }
  return { name: `${id.replace(/[^a-z0-9-]/gi, '-')}.json`, text: out };
}
