/** 003 T040 (SC-007, FR-011): nothing from the sheet but callsigns is stored or logged. */
import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY, JAN_15 } from './helpers.js';
import { csv, runSync, SHEET_URL, store } from './members-helpers.js';

const PERSONAL = [
  'Alice Liddell',
  'alice@wonder.example.test',
  '07700 900123',
  'Bob Fairweather',
  'bob.f@mail.example.test',
  '01632 960001',
  'Carol Singer',
  'Flat 2, 7 Hidden Lane',
];
const SHEET = [
  'Name,Callsign,Email,Phone,Address',
  'Alice Liddell,G0AAA,alice@wonder.example.test,07700 900123,"Flat 2, 7 Hidden Lane"',
  'Bob Fairweather,m0bbb/p,bob.f@mail.example.test,01632 960001,',
  // Someone typed a name into the callsign column: it must not be echoed in the report.
  'Carol Singer,Carol Singer,,,',
].join('\n');

let logs: string[] = [];
beforeEach(() => {
  logs = [];
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const)
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(' ')));
});
afterEach(() => vi.restoreAllMocks());

async function everyStoredValue(): Promise<string> {
  const tables = (
    await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'",
    ).all<{ name: string }>()
  ).results;
  const dumps = await Promise.all(tables.map(async (t) => JSON.stringify((await env.DB.prepare(`SELECT * FROM ${t.name}`).all()).results)));
  return dumps.join('\n');
}

describe('privacy of the membership sheet', () => {
  it('stores and logs callsigns only; never names, emails, phones, addresses or the sheet URL', async () => {
    await runSync(JAN_15, csv(SHEET));
    // A second run with a removal, so reports of removals are written too.
    await runSync(JAN_15 + DAY, csv(SHEET.replace('Bob Fairweather,m0bbb/p', 'Bob Fairweather,M0BBB')));
    const stored = await everyStoredValue();
    expect(stored).toContain('G0AAA');
    expect(stored).toContain('M0BBB');
    for (const p of PERSONAL) {
      expect(stored, p).not.toContain(p);
      expect(logs.join('\n'), p).not.toContain(p);
    }
    expect(stored).not.toContain('example.test');
    expect(stored).not.toContain('secret=abc123');
    expect(logs.join('\n')).not.toContain(SHEET_URL);
    expect(logs.join('\n')).not.toMatch(/G0AAA|M0BBB/);
    expect((await store().getList('members'))?.revision).toBeGreaterThan(0);
  });
});
