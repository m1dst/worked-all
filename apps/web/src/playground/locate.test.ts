/** 010 T012: JSON Pointer → place in the text, and JSON.parse errors → line and column. */
import { describe, expect, it } from 'vitest';
import { lineColumn, locate, parseDocument } from './locate.js';

const presets = import.meta.glob('../../../../contests/presets/*.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;

/** Every JSON Pointer in a value. */
function pointers(v: unknown, base = ''): string[] {
  const esc = (k: string) => k.replaceAll('~', '~0').replaceAll('/', '~1');
  if (Array.isArray(v)) return v.flatMap((x, i) => [`${base}/${i}`, ...pointers(x, `${base}/${i}`)]);
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => [`${base}/${esc(k)}`, ...pointers(x, `${base}/${esc(k)}`)]);
  return [];
}
function at(v: unknown, pointer: string): unknown {
  return pointer
    .split('/')
    .slice(1)
    .map((k) => k.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], v);
}

describe('locate', () => {
  it('finds every value of every preset (the slice parses to the value)', () => {
    let checked = 0;
    for (const [file, text] of Object.entries(presets)) {
      const doc = JSON.parse(text) as unknown;
      for (const p of pointers(doc)) {
        const r = locate(text, p);
        expect(r, `${file} ${p}`).not.toBeNull();
        expect(JSON.parse(text.slice(r!.start, r!.end)), `${file} ${p}`).toEqual(at(doc, p));
        expect(r!.exact).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('handles escaped keys, the root, and \\r\\n text', () => {
    const text = '{\r\n  "a/b": { "c~d": [1, {"e": "x"}] }\r\n}';
    expect(text.slice(locate(text, '/a~1b/c~0d/1/e')!.start, locate(text, '/a~1b/c~0d/1/e')!.end)).toBe('"x"');
    expect(locate(text, '/')).toMatchObject({ start: 0, exact: true });
    expect(locate(text, '')).toMatchObject({ start: 0, exact: true });
  });

  it('points at the nearest parent for a missing member', () => {
    const text = '{ "awards": [ { "leaderboard": "cw" } ] }';
    const r = locate(text, '/awards/0/title')!;
    expect(r.exact).toBe(false);
    expect(text.slice(r.start, r.end)).toBe('{ "leaderboard": "cw" }');
    expect(locate(text, '/awards/5')!.exact).toBe(false);
  });

  it('gives line and column for an offset', () => {
    expect(lineColumn('a\nbc\r\nd', 0)).toEqual({ line: 1, column: 1 });
    expect(lineColumn('a\nbc\r\nd', 3)).toEqual({ line: 2, column: 2 });
    expect(lineColumn('a\nbc\r\nd', 6)).toEqual({ line: 3, column: 1 });
  });
});

describe('parseDocument', () => {
  it('parses valid JSON', () => {
    expect(parseDocument('{"a":1}')).toEqual({ ok: true, doc: { a: 1 } });
  });
  it.each([
    ['a missing comma', '{\n  "a": 1\n  "b": 2\n}', 3],
    ['a trailing comma', '{\n  "a": 1,\n}', 3],
    ['an unterminated string', '{\n  "a": "x\n}', 2],
    ['empty text', '', 1],
  ])('reports %s with its line and column', (_name, text, line) => {
    const r = parseDocument(text);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.line).toBe(line);
      expect(r.column).toBeGreaterThanOrEqual(1);
      expect(r.message).toMatch(/\S/);
    }
  });
});
