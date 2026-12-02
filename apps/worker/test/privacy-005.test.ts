/**
 * 005 T052 (SC-009; constitution VII): logs carrying comments, names, QTH, addresses and emails are
 * uploaded through the real browser path (`recordToQsoInput`) and the Worker; none of those values
 * is in any table or log line afterwards, and the batch bodies hold only `QsoInput` fields.
 */
import { env } from 'cloudflare:test';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { QSO_EXTENDED_FIELDS } from '@sdarc/radio-kit/ham';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAs } from './client.js';
import { resetDb } from './helpers.js';
import { finishAll, NOW, setupWae, upload } from './scoring-helpers.js';

const PERSONAL = [
  'Rosalind Franklin',
  'Notting Hill Gate',
  '22 Acacia Avenue, Slough',
  'ros@example.test',
  'met at the rally, lovely chat',
  'Hans Becker',
  'hans@example.test',
];
const field = (k: string, v: string) => `<${k}:${v.length}>${v}`;
const ADIF = [
  ['DL1ABC', '20270301', 'Rosalind Franklin', 'Notting Hill Gate', '22 Acacia Avenue, Slough', 'ros@example.test', 'met at the rally, lovely chat'],
  ['DK5XYZ', '20270302', 'Hans Becker', 'Berlin', 'Somewhere 1', 'hans@example.test', 'QSL via bureau'],
]
  .map(
    ([call, date, name, qth, addr, email, comment]) =>
      [
        field('CALL', call!),
        field('QSO_DATE', date!),
        field('TIME_ON', '120000'),
        field('BAND', '20m'),
        field('MODE', 'CW'),
        field('NAME', name!),
        field('QTH', qth!),
        field('ADDRESS', addr!),
        field('EMAIL', email!),
        field('COMMENT', comment!),
        field('NOTES', comment!),
      ].join('') + '<EOR>',
  )
  .join('\n');

let logs: string[] = [];
beforeEach(async () => {
  await resetDb();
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
  return (await Promise.all(tables.map(async (t) => JSON.stringify((await env.DB.prepare(`SELECT * FROM "${t.name}"`).all()).results)))).join('\n');
}

describe('privacy of uploaded logs (SC-009)', () => {
  it('sends only QsoInput fields and stores and logs none of the personal fields', async () => {
    await setupWae(['G4OED']);
    const { c } = await registerAs('G4OED', { now: NOW });
    const records = parseAdif(ADIF).records.map((r) => recordToQsoInput(r));
    const allowed = new Set(['call', 'station', 'operator', 'date', 'time', 'mode', 'submode', 'band', 'freq', 'grid', ...QSO_EXTENDED_FIELDS, 'custom']);
    for (const r of records) for (const k of Object.keys(r)) expect(allowed.has(k), k).toBe(true);
    expect(JSON.stringify(records)).not.toMatch(/Rosalind|Acacia|example\.test|rally/);

    const { importId } = await upload(c, records);
    await finishAll(c, importId);
    // A client that sends extra fields anyway is refused per record, and nothing of it is kept.
    await upload(c, [{ ...records[0], name: 'Rosalind Franklin', comment: 'met at the rally, lovely chat' }]);

    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM contacts').first()).toEqual({ n: 2 });
    const stored = await everyStoredValue();
    const logged = logs.join('\n');
    for (const p of PERSONAL) {
      expect(stored, p).not.toContain(p);
      expect(logged, p).not.toContain(p);
    }
  });
});
