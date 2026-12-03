/** 013 T006: the organiser tools' test clock is local-only. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cliNow } from '../lib/clock.js';

const REAL = Date.UTC(2026, 11, 3, 9);

describe('cliNow', () => {
  it('unset: the real clock, local or remote', () => {
    expect(cliNow({}, false, () => REAL)).toBe(REAL / 1000);
    expect(cliNow({ WA_TEST_NOW: ' ' }, true, () => REAL)).toBe(REAL / 1000);
  });

  it('set, against a local database: that time', () => {
    expect(cliNow({ WA_TEST_NOW: '2027-12-05T00:00:01Z' }, false, () => REAL)).toBe(Date.UTC(2027, 11, 5, 0, 0, 1) / 1000);
  });

  it('set, against --env remote: refused', () => {
    expect(() => cliNow({ WA_TEST_NOW: '2027-01-01T00:00:00Z' }, true)).toThrow(/WA_TEST_NOW is for local test databases only/);
  });

  it('an invalid time: refused', () => {
    expect(() => cliNow({ WA_TEST_NOW: 'tomorrow' }, false)).toThrow(/must be an ISO date and time/);
  });

  it.each(['admin', 'archive', 'entrants', 'refdata', 'results', 'scoring'])('scripts/%s.ts takes "now" from cliNow, not Date.now()', (tool) => {
    const src = readFileSync(`scripts/${tool}.ts`, 'utf8');
    expect(src).toContain('cliNow(process.env, ');
    expect(src).not.toMatch(/now: Math\.floor\(Date\.now\(\) \/ 1000\)/);
  });
});
