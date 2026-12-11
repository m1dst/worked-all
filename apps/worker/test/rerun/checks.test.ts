/**
 * 025 T004 (research R1): the per-record checks an upload makes, shared with the re-run. An upload
 * checks against the open contests; a re-run checks against one closed contest's own window.
 */
import { env } from 'cloudflare:test';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import type { Contest } from '@worked-all/rules-engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkRecords } from '../../src/scoring/checks.js';
import { windowOf } from '../../src/scoring/map-batch.js';
import { createScoringStore } from '../../src/scoring/store.js';
import { CONTEST, refStore, scrabble2026, scrabbleIn, sourceFiles } from './helpers.js';

const records = (adi: string) => parseAdif(adi).records.map((r) => recordToQsoInput(r, { extended: true }));
const log = (call: string) => records(sourceFiles().logs[`log-${call}.adi`]!);
const target = [{ id: CONTEST, w: windowOf(scrabble2026 as unknown as Contest) }];
const LATE_NOVEMBER = Date.parse('2026-11-30T23:59:30Z') / 1000;
const LATER = Date.parse('2026-12-11T12:00:00Z') / 1000;

describe('checkRecords', () => {
  it("accepts a log in the target contest's window and refuses what falls outside it", () => {
    const r = checkRecords(log('G0TST'), { now: LATER, callsign: 'G0TST', aliases: [], windows: target });
    expect(r.candidates).toHaveLength(8);
    expect(r.rejections).toEqual([{ index: 8, code: 'OUTSIDE_OPEN_CONTESTS' }]);
    expect(r.candidates.every((c) => c.contests.join() === CONTEST)).toBe(true);
  });

  it('refuses everything when no window is given (a closed contest takes no uploads)', () => {
    const r = checkRecords(log('G0TST'), { now: LATER, callsign: 'G0TST', aliases: [], windows: [] });
    expect(r.candidates).toHaveLength(0);
    expect(new Set(r.rejections.map((x) => x.code))).toEqual(new Set(['OUTSIDE_OPEN_CONTESTS']));
  });

  it("refuses another station's log as an upload would", () => {
    const r = checkRecords(log('G4AND'), { now: LATER, callsign: 'G0TST', aliases: [], windows: target });
    expect(r.candidates).toHaveLength(0);
    expect(r.rejections.every((x) => x.code !== 'OUTSIDE_OPEN_CONTESTS')).toBe(true);
  });

  it('accepts an approved alias as the station', () => {
    const r = checkRecords(log('G4AND'), { now: LATER, callsign: 'G0TST', aliases: ['G4AND'], windows: target });
    expect(r.candidates.length).toBeGreaterThan(0);
  });

  it('dates arrival now for an upload and at the contact for a re-run (research R2)', () => {
    const upload = checkRecords(log('G0TST'), { now: LATER, callsign: 'G0TST', aliases: [], windows: target });
    const rerun = checkRecords(log('G0TST'), { now: LATER, callsign: 'G0TST', aliases: [], windows: target, receivedAt: 'qso' });
    expect(upload.candidates.every((c) => c.eq.receivedAt === LATER)).toBe(true);
    expect(rerun.candidates.every((c) => c.eq.receivedAt === c.eq.qso.qsoAt)).toBe(true);
    expect(rerun.candidates.map((c) => c.eq.fingerprint)).toEqual(upload.candidates.map((c) => c.eq.fingerprint));
  });

  it('refuses malformed records', () => {
    const r = checkRecords([null, [], { call: 'K1ABC' }], { now: LATER, callsign: 'G0TST', aliases: [], windows: target });
    expect(r.rejections.map((x) => x.code)).toEqual(['MALFORMED_RECORD', 'MALFORMED_RECORD', 'MALFORMED_RECORD']);
  });
});

describe('the upload path uses the same checks', () => {
  beforeEach(() => scrabbleIn('open'));

  it('gives the same accepted contacts and refusals as checkRecords for an open contest', async () => {
    await env.DB.prepare("INSERT INTO players (id, callsign, status, created_at, updated_at) VALUES (1, 'G0TST', 'active', 0, 0)").run();
    const store = createScoringStore(env.DB, refStore(), { playerId: 1, callsign: 'G0TST' }, LATE_NOVEMBER);
    const viaUpload = await store.prepare(log('G0TST'), { playerId: 1, now: LATE_NOVEMBER, request: {} as never });
    const direct = checkRecords(log('G0TST'), { now: LATE_NOVEMBER, callsign: 'G0TST', aliases: [], windows: target });
    expect(viaUpload.rejections).toEqual(direct.rejections);
    expect(viaUpload.fingerprints).toEqual(direct.candidates.map((c) => c.eq.fingerprint));
  });
});
