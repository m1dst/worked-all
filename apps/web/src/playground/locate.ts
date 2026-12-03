/**
 * Where a validator issue is in the document's text (010 research R3): a small scanner that walks
 * the JSON text to a JSON Pointer and returns the value's start and end, or the nearest parent's
 * when the member is missing. Text that isn't JSON is reported with a line and column, from our
 * own scan (browsers word `JSON.parse` errors differently).
 */

export interface Located {
  start: number;
  end: number;
  /** False when the pointer's member is missing and this is its nearest parent. */
  exact: boolean;
}

export type Parsed = { ok: true; doc: unknown } | { ok: false; line: number; column: number; message: string };

class ScanError extends Error {
  constructor(
    message: string,
    readonly at: number,
  ) {
    super(message);
  }
}

/** A minimal JSON scanner that records where each value starts and ends. */
class Scanner {
  i = 0;
  constructor(readonly s: string) {}

  ws(): void {
    while (this.i < this.s.length && ' \t\r\n'.includes(this.s[this.i]!)) this.i++;
  }

  fail(message: string): never {
    throw new ScanError(message, this.i);
  }

  /** Skips one value; returns its [start, end). */
  value(): [number, number] {
    this.ws();
    const start = this.i;
    const c = this.s[this.i];
    if (c === '{') this.object(() => this.value());
    else if (c === '[') this.array(() => this.value());
    else if (c === '"') this.string();
    else if (c !== undefined && /[-0-9]/.test(c)) this.number();
    else if (this.s.startsWith('true', this.i)) this.i += 4;
    else if (this.s.startsWith('false', this.i)) this.i += 5;
    else if (this.s.startsWith('null', this.i)) this.i += 4;
    else this.fail(c === undefined ? 'The document ends where a value was expected.' : `Unexpected character ${JSON.stringify(c)} where a value was expected.`);
    return [start, this.i];
  }

  string(): string {
    const start = this.i;
    this.i++;
    while (this.i < this.s.length) {
      const c = this.s[this.i]!;
      if (c === '\\') this.i += 2;
      else if (c === '"') {
        this.i++;
        return JSON.parse(this.s.slice(start, this.i)) as string;
      } else if (c === '\n') this.fail('A string is not closed before the end of the line.');
      else this.i++;
    }
    return this.fail('A string is not closed.');
  }

  number(): void {
    const m = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(this.s.slice(this.i));
    if (!m) this.fail('A number is not well formed.');
    this.i += m[0].length;
  }

  /** Calls `member(key)` with the cursor before each member's value. */
  object(member: (key: string) => void): void {
    this.i++;
    this.ws();
    if (this.s[this.i] === '}') {
      this.i++;
      return;
    }
    for (;;) {
      this.ws();
      if (this.s[this.i] !== '"')
        this.fail(this.s[this.i] === '}' ? 'A comma is followed by "}" (trailing comma).' : 'A member name (in double quotes) was expected.');
      const key = this.string();
      this.ws();
      if (this.s[this.i] !== ':') this.fail(`":" was expected after "${key}".`);
      this.i++;
      member(key);
      this.ws();
      if (this.s[this.i] === ',') {
        this.i++;
        continue;
      }
      if (this.s[this.i] === '}') {
        this.i++;
        return;
      }
      this.fail('"," or "}" was expected (is a comma missing?).');
    }
  }

  array(item: (index: number) => void): void {
    this.i++;
    this.ws();
    if (this.s[this.i] === ']') {
      this.i++;
      return;
    }
    for (let n = 0; ; n++) {
      this.ws();
      if (this.s[this.i] === ']') this.fail('A comma is followed by "]" (trailing comma).');
      item(n);
      this.ws();
      if (this.s[this.i] === ',') {
        this.i++;
        continue;
      }
      if (this.s[this.i] === ']') {
        this.i++;
        return;
      }
      this.fail('"," or "]" was expected (is a comma missing?).');
    }
  }
}

const unescape = (k: string) => k.replaceAll('~1', '/').replaceAll('~0', '~');

export function locate(text: string, pointer: string): Located | null {
  const parts = pointer === '' || pointer === '/' ? [] : pointer.split('/').slice(1).map(unescape);
  const sc = new Scanner(text);
  try {
    let best: Located | null = null;
    const walk = (depth: number): void => {
      sc.ws();
      const start = sc.i;
      const c = text[sc.i];
      const want = parts[depth];
      let found = false;
      if (depth < parts.length && c === '{')
        sc.object((key) => {
          if (key === want && !found) {
            found = true;
            walk(depth + 1);
          } else sc.value();
        });
      else if (depth < parts.length && c === '[')
        sc.array((n) => {
          if (String(n) === want && !found) {
            found = true;
            walk(depth + 1);
          } else sc.value();
        });
      else sc.value();
      if (depth === parts.length) best = { start, end: sc.i, exact: true };
      else if (!found) best ??= { start, end: sc.i, exact: false };
    };
    walk(0);
    return best;
  } catch {
    return null;
  }
}

export function lineColumn(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < text.length; i++)
    if (text[i] === '\n') {
      line++;
      lineStart = i + 1;
    }
  return { line, column: offset - lineStart + 1 };
}

export function parseDocument(text: string): Parsed {
  const sc = new Scanner(text);
  try {
    sc.value();
    sc.ws();
    if (sc.i < text.length) sc.fail('Unexpected text after the document.');
  } catch (e) {
    if (e instanceof ScanError) return { ok: false, ...lineColumn(text, e.at), message: e.message };
    throw e;
  }
  return { ok: true, doc: JSON.parse(text) as unknown };
}
