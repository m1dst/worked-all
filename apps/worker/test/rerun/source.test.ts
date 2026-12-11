/** 025 T008: reading a re-run's source folder (data-model.md, "The import source"). */
import { describe, expect, it } from 'vitest';
import { readSource, RerunError } from '../../src/rerun/source.js';
import { sourceFiles } from './helpers.js';

const sha256 = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

describe('readSource', () => {
  it('maps each log to its entrant, parses the records, and hashes every file', async () => {
    const f = sourceFiles();
    const s = await readSource(f);
    expect(s.entrants.map((e) => [e.callsign, e.group, e.records.length])).toEqual([
      ['G0TST', 'SWINDON', 9],
      ['G4AND', 'ANDOVER', 3],
      ['M0KYB', 'SWINDON', expect.any(Number)],
    ]);
    expect(s.unmatched).toEqual({ logs: [], entrants: [] });
    expect(s.files['entrants.json']).toBe(await sha256(f.entrants));
    expect(s.files['log-G0TST.adi']).toBe(await sha256(f.logs['log-G0TST.adi']!));
  });

  it('upper-cases callsigns and joins numbered logs (log-<CALL>-<n>.adi) to one entrant', async () => {
    const f = sourceFiles();
    const s = await readSource({
      entrants: JSON.stringify([{ callsign: 'g0tst' }]),
      logs: { 'log-G0TST.adi': f.logs['log-G0TST.adi']!, 'log-g0tst-2.adi': f.logs['log-G0TST.adi']! },
    });
    expect(s.entrants).toHaveLength(1);
    expect(s.entrants[0]).toMatchObject({ callsign: 'G0TST', logs: ['log-G0TST.adi', 'log-g0tst-2.adi'] });
    expect(s.entrants[0]!.records).toHaveLength(18);
  });

  it('reports logs with no entrant and entrants with no log', async () => {
    const f = sourceFiles();
    const s = await readSource({ entrants: JSON.stringify([{ callsign: 'G0TST' }, { callsign: 'M0NEW' }]), logs: { ...f.logs, 'notes.adi': '' } });
    expect(s.unmatched).toEqual({ logs: ['log-G4AND.adi', 'log-M0KYB.adi', 'notes.adi'], entrants: ['M0NEW'] });
  });

  it('refuses a malformed entrant list or a duplicate entrant', async () => {
    for (const entrants of ['nope', '{}', '[{"group":"X"}]', '[{"callsign":"G0TST","declarations":"x"}]', '[{"callsign":"G0TST"},{"callsign":"g0tst"}]']) {
      const e = await readSource({ entrants, logs: {} }).catch((x: unknown) => x);
      expect(e, entrants).toBeInstanceOf(RerunError);
      expect((e as RerunError).code).toBe('SOURCE_INVALID');
    }
  });
});
