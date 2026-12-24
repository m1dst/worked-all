/**
 * 040 US3 (FR-018; research R4): re-uploading after a primary switch adds nothing twice. A record
 * with no station callsign or operator takes its fingerprint from the callsign the account
 * registered with (player_identity.fingerprint_callsign), while its stored station_call follows the
 * current primary. Accounts that never switch get the same fingerprints as before 040.
 */
import { env } from 'cloudflare:test';
import { normalizeQso, qsoFingerprint, type QsoInput } from '@sdarc/radio-kit/ham';
import { beforeEach, describe, expect, it } from 'vitest';
import { addAlias } from '../src/entrants/aliases.js';
import { switchPrimary } from '../src/entrants/primary.js';
import { registerAs } from './client.js';
import { resetDb } from './helpers.js';
import { finishAll, NOW, playerId, setupWae, upload } from './scoring-helpers.js';

const db = () => env.DB;

/** Twelve contacts in WAE 2027 with no station callsign or operator, and one naming 2E0WHQ. */
const assumed: QsoInput[] = Array.from({ length: 12 }, (_, i) => ({
  call: `DL${i + 1}ABC`,
  date: '20270310',
  time: `12${String(i).padStart(2, '0')}`,
  band: '20m',
  mode: 'CW',
}));
const named: QsoInput = { call: 'F5XYZ', date: '20270311', time: '1300', band: '40m', mode: 'SSB', station: '2E0WHQ' };

async function uploadAll(c: Awaited<ReturnType<typeof registerAs>>['c'], records: QsoInput[]) {
  const r = await upload(c, records);
  await finishAll(c, r.importId);
  return r;
}

const contacts = async (pid: number) =>
  (
    await db()
      .prepare('SELECT fingerprint, station_call, station_source FROM contacts WHERE player_id = ?1 ORDER BY fingerprint')
      .bind(pid)
      .all<{ fingerprint: string; station_call: string; station_source: string }>()
  ).results;

beforeEach(() => resetDb());

describe('re-uploading after a switch', () => {
  it('the same log again in merge mode stores nothing new; new assumed records show the new primary', async () => {
    await setupWae(['2E0WHQ', 'M9WHQ']);
    const { c } = await registerAs('2E0WHQ', { now: NOW });
    const pid = await playerId('2E0WHQ');
    await addAlias(db(), { playerId: pid, alias: 'M9WHQ', organiser: 'M0ORG', reason: 'second licence', now: NOW - 60 });
    await uploadAll(c, [...assumed, named]);
    const before = await contacts(pid);
    expect(before).toHaveLength(13);
    expect(before.filter((r) => r.station_source === 'assumed').every((r) => r.station_call === '2E0WHQ')).toBe(true);

    await switchPrimary(db(), { playerId: pid, to: 'M9WHQ', actor: `entrant:${pid}`, reason: null, now: NOW, by: 'entrant' });
    c.now = NOW + 60;
    const extra: QsoInput = { call: 'EA1ZZZ', date: '20270312', time: '0900', band: '15m', mode: 'CW' };
    await uploadAll(c, [...assumed, named, extra]);
    const after = await contacts(pid);
    expect(after).toHaveLength(14);
    // Every contact stored before is still there under the same fingerprint, unchanged.
    for (const row of before) expect(after).toContainEqual(row);
    const added = after.find((r) => !before.some((b) => b.fingerprint === r.fingerprint))!;
    expect(added).toMatchObject({ station_call: 'M9WHQ', station_source: 'assumed' });
    expect(added.fingerprint.startsWith('2E0WHQ|')).toBe(true);
  });

  it('an account that never switched gets the fingerprints it had before 040', async () => {
    await setupWae(['G4OED']);
    const { c } = await registerAs('G4OED', { now: NOW });
    const pid = await playerId('G4OED');
    await uploadAll(c, assumed);
    const stored = (await contacts(pid)).map((r) => r.fingerprint);
    const expected = assumed
      .map((r) => {
        const n = normalizeQso(r);
        if (!n.ok) throw new Error(n.reason);
        return qsoFingerprint(n.qso, 'G4OED');
      })
      .sort();
    expect(stored).toEqual(expected);
  });
});
