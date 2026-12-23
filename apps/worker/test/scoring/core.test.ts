/** 005 T012–T014: contest cache, mapping window, contact conversion and the daily write guard. */
import { env } from 'cloudflare:test';
import type { Contest, EngineQso } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { contactRowOf, engineQsoOf } from '../../src/scoring/contacts.js';
import { couldCount, windowOf } from '../../src/scoring/map-batch.js';
import { RECORDS_PER_BATCH, CONTACTS_PER_STEP } from '../../src/scoring/limits.js';
import { nextMidnight, recordWrites, recordWritesStmt, scoringMayRun, uploadsOpen } from '../../src/scoring/usage.js';
import { openContestsFor } from '../../src/scoring/contest-cache.js';
import wae2027 from '../../../../contests/presets/wae-2027.json';
import { resetDb } from '../helpers.js';

const db = () => env.DB;
const T = Date.UTC(2027, 0, 10, 12) / 1000;

beforeEach(() => resetDb());

describe('limits', () => {
  it('are the documented sizes', () => {
    expect([RECORDS_PER_BATCH, CONTACTS_PER_STEP]).toEqual([125, 1000]);
  });
});

describe('windowOf / couldCount', () => {
  const contest = {
    period: { start: '2027-01-01T00:00:00Z', end: '2027-12-01T00:00:00Z', uploadsCloseAt: '2028-01-01T00:00:00Z' },
    contacts: { bands: ['20m', '40m'], modes: 'all' },
    leaderboards: [
      { id: 'main', title: 'M' },
      { id: 'six', title: 'S', contacts: { bands: ['6m'] } },
    ],
  } as unknown as Contest;
  it('unions board overrides and uses start-inclusive, end-exclusive periods', () => {
    const w = windowOf(contest);
    const at = Date.UTC(2027, 5, 1) / 1000;
    expect(couldCount(w, { qsoAt: at, band: '20m', mode: 'CW' })).toBe(true);
    expect(couldCount(w, { qsoAt: at, band: '6m', mode: 'FT8' })).toBe(true);
    expect(couldCount(w, { qsoAt: at, band: '2m', mode: 'FM' })).toBe(false);
    expect(couldCount(w, { qsoAt: w.start, band: '20m', mode: 'CW' })).toBe(true);
    expect(couldCount(w, { qsoAt: w.end, band: '20m', mode: 'CW' })).toBe(false);
  });
});

describe('contacts', () => {
  it('round-trips an engine QSO through the stored row', () => {
    const eq: EngineQso = {
      qso: {
        workedCallsign: 'DL1ABC',
        stationCallsign: 'G4OED',
        operator: null,
        qsoAt: T,
        band: '20m',
        mode: 'CW',
        locator: 'JO62',
        locatorStatus: 'valid',
        extra: { potaRef: 'DE-0001', txPower: 100, bandRx: '70cm' },
      },
      stationCall: 'G4OED',
      stationSource: 'station_callsign',
      fingerprint: 'G4OED|DL1ABC|20270110T120000|20m|CW',
      custom: { county: 'HANTS' },
    };
    const row = contactRowOf(eq, null, { 'wae-2027': { county: 'HANTS' } });
    expect(engineQsoOf(row, 'wae-2027')).toEqual(eq);
    expect(engineQsoOf(row, 'other')).toEqual({ ...eq, custom: undefined });
    expect('custom' in engineQsoOf(row, 'other')).toBe(false);
  });
});

describe('usage guard', () => {
  it('stops uploads at 70,000 rows and scoring at 90,000, resuming at midnight UTC', async () => {
    expect(await uploadsOpen(db(), T)).toEqual({ open: true });
    await recordWrites(db(), [{ meta: { rows_written: 69_998 } }], T, 1);
    expect(await uploadsOpen(db(), T)).toEqual({ open: true });
    await recordWritesStmt(db(), 0, T).run();
    expect(await uploadsOpen(db(), T)).toEqual({ open: false, resumesAt: nextMidnight(T) });
    expect(nextMidnight(T)).toBe(Date.UTC(2027, 0, 11) / 1000);
    expect((await scoringMayRun(db(), T)).ok).toBe(true);
    await recordWritesStmt(db(), 20_000, T).run();
    expect((await scoringMayRun(db(), T)).ok).toBe(false);
    expect(await uploadsOpen(db(), T + 86_400)).toEqual({ open: true });
    expect(await db().prepare('SELECT uploads FROM usage_daily').first()).toEqual({ uploads: 1 });
  });
});

describe('openContestsFor', () => {
  it('lists open contests and closed ones still taking uploads, with the entry status', async () => {
    const put = (id: string, status: string, close: number) =>
      db()
        .prepare(
          "INSERT INTO contests (id, title, status, rules_json, rules_hash, starts_at, ends_at, uploads_close_at, created_at, updated_at) VALUES (?1, ?1, ?2, ?3, 'h', 0, 1, ?4, 0, 0)",
        )
        .bind(id, status, JSON.stringify(wae2027), close)
        .run();
    await put('a-open', 'open', T + 10);
    await put('b-closed', 'closed', T + 10);
    await put('c-late', 'closed', T);
    await put('d-draft', 'published', T + 10);
    await db().prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (7, 'G4OED', 'active', 0, 0)").run();
    await db()
      .prepare("INSERT INTO entries (contest_id, player_id, status, entered_at, entered_by, updated_at) VALUES ('b-closed', 7, 'active', 0, 'entrant', 0)")
      .run();
    const r = await openContestsFor(db(), 7, T);
    expect(r.map((c) => [c.row.id, c.entryStatus])).toEqual([
      ['a-open', null],
      ['b-closed', 'active'],
    ]);
  });
});
