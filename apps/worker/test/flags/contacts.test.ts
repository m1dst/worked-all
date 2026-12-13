/**
 * 028 T025 (US3; FR-015, FR-016): My contacts carries each worked station's country and flag in a
 * country contest ("Not recognised" as null), and nothing extra elsewhere; no extra statements.
 */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import was2023 from '../../../../contests/presets/was-2023.json';
import { registerAs, registerContest } from '../client.js';
import { countingDb, resetDb } from '../helpers.js';
import { finishAll, NOW, playerId, recordsOf, setupWae, upload } from '../scoring-helpers.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import { myContacts } from '../../src/scoring/contacts.js';

const LOG = [
  '<CALL:5>DL1AB <QSO_DATE:8>20270306 <TIME_ON:6>120000 <BAND:3>20m <MODE:3>SSB <STATION_CALLSIGN:5>G4OED <GRIDSQUARE:4>JO62 <EOR>',
  '<CALL:6>GM4XYZ <QSO_DATE:8>20270306 <TIME_ON:6>121000 <BAND:3>20m <MODE:3>SSB <STATION_CALLSIGN:5>G4OED <GRIDSQUARE:4>IO85 <EOR>',
  '<CALL:6>QQ9QQQ <QSO_DATE:8>20270306 <TIME_ON:6>122000 <BAND:3>20m <MODE:3>SSB <STATION_CALLSIGN:5>G4OED <GRIDSQUARE:4>IO91 <EOR>',
].join('\n');
const squares = {
  ...was2023,
  id: 'was-test',
  period: { ...was2023.period, start: '2027-01-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2027-12-05T00:00:00Z' },
};

let pid: number;
beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED']);
  await registerContest(squares, 'open');
  const { c } = await registerAs('G4OED', { now: NOW });
  const { importId } = await upload(c, recordsOf(LOG));
  await finishAll(c, importId);
  pid = await playerId('G4OED');
});

describe('My contacts', () => {
  it('a country contest has a Country column: name and flag, or null when not recognised', async () => {
    const r = (await myContacts(env.DB, createD1RefStore(env.DB), 'wae-2027', pid, NOW))!;
    expect(r.countryColumn).toBe(true);
    expect(Object.fromEntries(r.contacts.map((x) => [x.workedCall, x.country]))).toEqual({
      DL1AB: { name: 'Germany', flag: 'de' },
      GM4XYZ: { name: 'Scotland', flag: 'gb-sct' },
      QQ9QQQ: null,
    });
  });

  it('a grid-square contest has none', async () => {
    const r = (await myContacts(env.DB, createD1RefStore(env.DB), 'was-test', pid, NOW))!;
    expect(r.contacts.length).toBeGreaterThan(0);
    expect('countryColumn' in r).toBe(false);
    expect(r.contacts.some((x) => 'country' in x)).toBe(false);
  });

  it('makes the same number of statements as before', async () => {
    await myContacts(env.DB, createD1RefStore(env.DB), 'wae-2027', pid, NOW); // warm the compiled-contest cache
    const c = countingDb(env.DB);
    await myContacts(c.db, createD1RefStore(c.db), 'wae-2027', pid, NOW);
    expect(c.queries()).toBe(BEFORE);
  });
});

/** Measured on the code before 028's Country column (T025). */
const BEFORE = 12;
