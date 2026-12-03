/**
 * Moving a rules document by whole years (moved from 008's `contest new`, 010 R10): every ISO
 * date-time string moves, 29 February becomes 28 February in a common year, the id is replaced
 * and the year in the title follows. Pure; the source is not changed.
 */

/** The document has nothing to move from. */
export class MoveError extends Error {}

const ISO = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z)$/;
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function moveDate(text: string, years: number): { text: string; clamped: boolean } {
  const m = ISO.exec(text);
  if (!m) return { text, clamped: false };
  const y = Number(m[1]) + years;
  const clamped = m[2] === '02' && m[3] === '29' && !leap(y);
  return { text: `${String(y).padStart(4, '0')}-${m[2]}-${clamped ? '28' : m[3]}${m[4]}`, clamped };
}

export interface Moved {
  doc: Record<string, unknown>;
  fromYear: number;
  toYear: number;
  notes: string[];
}

export function moveContest(source: Record<string, unknown>, opts: { id: string; year?: number; title?: string }): Moved {
  const period = source.period as { start?: string } | undefined;
  const fromYear = Number(/^\d{4}/.exec(period?.start ?? '')?.[0]);
  if (!Number.isInteger(fromYear)) throw new MoveError('The source has no period.start to move from.');
  const toYear = opts.year ?? fromYear + 1;
  const years = toYear - fromYear;
  const notes: string[] = [];
  const yearWord = new RegExp(`\\b${fromYear}\\b`, 'g');

  const walk = (v: unknown, path: string): unknown => {
    if (typeof v === 'string') {
      const r = moveDate(v, years);
      if (r.clamped) notes.push(`${path}: 29 February doesn't exist in ${toYear}; moved to 28 February (${r.text}).`);
      return r.text;
    }
    if (Array.isArray(v)) return v.map((x, i) => walk(x, `${path}/${i}`));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, `${path}/${k}`)]));
    return v;
  };
  const doc = walk(source, '') as Record<string, unknown>;
  doc.id = opts.id;
  const oldTitle = String(source.title ?? '');
  doc.title = opts.title ?? (yearWord.test(oldTitle) ? oldTitle.replace(yearWord, String(toYear)) : oldTitle);
  if (!opts.title && doc.title === oldTitle) notes.push(`The title "${oldTitle}" has no year to move; set one with --title.`);
  // Free text may mention the year; it is the organiser's to review.
  const text = JSON.stringify(source.text ?? {});
  if (new RegExp(`\\b${fromYear}\\b`).test(text)) notes.push(`The rules text (text.*) mentions ${fromYear}; review it before publishing.`);
  return { doc, fromYear, toYear, notes };
}
