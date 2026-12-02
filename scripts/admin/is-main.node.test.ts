/** 008 T004: a runner knows whether it was started directly (so `admin` can import it). */
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isMain } from '../lib/is-main.js';

describe('isMain', () => {
  const file = process.platform === 'win32' ? 'L:\\Projects\\x\\scripts\\entrants.ts' : '/projects/x/scripts/entrants.ts';
  const url = pathToFileURL(file).href;

  it('is true for the entry file, with or without the extension', () => {
    expect(isMain(url, file)).toBe(true);
    expect(isMain(url, file.replace(/\.ts$/, ''))).toBe(true);
  });

  it('is false for another file or no entry', () => {
    expect(isMain(url, file.replace('entrants', 'admin'))).toBe(false);
    expect(isMain(url, undefined)).toBe(false);
  });

  it.runIf(process.platform === 'win32')('ignores case and slash direction on Windows', () => {
    expect(isMain(url, 'l:/projects/X/scripts/ENTRANTS.ts')).toBe(true);
  });
});
