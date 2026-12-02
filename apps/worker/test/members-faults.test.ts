/** 003 T039 (SC-002): a bad sheet never replaces the list in force. */
import { describe, expect, it } from 'vitest';
import { DAY, JAN_15 } from './helpers.js';
import { csv, runSync, sheet, store } from './members-helpers.js';

const BASE = ['G0AAA', 'G0BBB', 'G0CCC', 'G0DDD', 'G0EEE'];

const FAULTS: { name: string; response: Parameters<typeof runSync>[1]; status: 'failed' | 'held'; reason: string }[] = [
  { name: 'unreachable', response: new TypeError('network'), status: 'failed', reason: 'unreachable' },
  { name: 'HTTP error', response: { status: 403, body: 'denied' }, status: 'failed', reason: 'http-error 403' },
  {
    name: 'not a CSV (an HTML sign-in page)',
    response: { status: 200, body: '<!doctype html><html><body>Sign in</body></html>' },
    status: 'failed',
    reason: 'column-missing',
  },
  { name: 'over 1 MB', response: csv(sheet(BASE) + `# ${'x'.repeat(1_000_001)}\n`), status: 'failed', reason: 'too-large' },
  {
    name: 'more than 5,000 rows',
    response: csv(
      sheet(Array.from({ length: 5_001 }, (_, i) => `G${i % 10}A${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + (Math.floor(i / 26) % 26))}`)),
    ),
    status: 'failed',
    reason: 'too-many-rows',
  },
  { name: 'callsign column renamed', response: csv(sheet(BASE, 'Call sign')), status: 'failed', reason: 'column-missing' },
  { name: 'sheet emptied', response: csv('Name,Callsign,Email,Phone\n'), status: 'held', reason: 'empty-sheet' },
  { name: 'unterminated quote', response: csv('Name,Callsign\n"Ann,G0AAA\n'), status: 'failed', reason: 'malformed' },
];

describe('membership sheet faults keep the list in force', () => {
  for (const f of FAULTS) {
    it(f.name, async () => {
      await runSync(JAN_15, csv(sheet(BASE)));
      const r = await runSync(JAN_15 + DAY, f.response);
      expect(r.outcome).toBe(f.status);
      const s = store();
      expect(await s.getList('members')).toMatchObject({ revision: 1 });
      expect((await s.openPeriods('members')).map((p) => p.value)).toEqual(BASE);
      expect((await s.syncRuns('members'))[0]).toMatchObject({ status: f.status, reason: f.reason });
    });
  }
});
