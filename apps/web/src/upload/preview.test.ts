/** 005 T019: the upload preview (pure; the server-equality check is in apps/worker/test/imports-005.test.ts). */
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { normalizeQso, qsoFingerprint, resolveStation } from '@sdarc/radio-kit/ham';
import { assembleRefData } from '@worked-all/refdata';
import { compileContest, enrichQso, mapQso, winnersOf, type Contest, type EntrantContext } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import wae2027 from '../../../../contests/presets/wae-2027.json';
import ctyNewer from '../../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import g4oed1200 from '../../../worker/test/fixtures/logs/g4oed-1200.adi?raw';
import { previewLog, type Bootstrap, type BootstrapContest } from './preview.js';

const NOW = Date.UTC(2027, 11, 2, 12) / 1000;
const table = parseCountryFile(ctyNewer, { source: 'cty-newer.dat' });
const context: EntrantContext = { entrantId: '1', callsign: 'G4OED', aliases: [], group: null, declarations: {}, lists: ['members'], firstUploadAt: null };
const members = { name: 'members', version: 'members@1', entries: [{ value: 'G4OED' }] };
const invited = { name: 'invited', version: 'invited@0', entries: [] };

function bootstrap(over: Partial<BootstrapContest> = {}): Bootstrap {
  return {
    contests: [
      {
        id: 'wae-2027',
        title: 'Worked All Europe 2027',
        rules: wae2027 as unknown as Contest,
        rulesHash: 'h',
        versions: { country: '2027-01-15', lists: { members: 'members@1', invited: 'invited@0' } },
        entry: { status: 'active', eligible: true, declarationsNeeded: [] },
        context,
        winners: [],
        scores: {},
        uploadsCloseAt: '2027-12-05T00:00:00Z',
        ...over,
      },
    ],
    limits: { recordsPerBatch: 250, maxBatches: 400 },
    uploadsOpen: true,
  };
}
const run = (b: Bootstrap) =>
  previewLog(g4oed1200, { callsign: 'G4OED', aliases: [], bootstrap: b, countryTable: table, lists: { 'members@1': members, 'invited@0': invited }, now: NOW });

describe('previewLog', () => {
  it('reports new credits, the score after and reasons, and what to send', () => {
    const r = run(bootstrap());
    expect(r.records).toBe(1200);
    const codes = Object.fromEntries(r.refused.map((x) => [x.code, x.count]));
    expect(codes.STATION_MISMATCH).toBeGreaterThan(0);
    expect(codes.OUTSIDE_OPEN_CONTESTS).toBeGreaterThan(0);
    const c = r.contests[0]!;
    expect(c.newCredits).toBeGreaterThan(20);
    expect(c.examples).toHaveLength(5);
    expect(c.scoreAfter.overall).toBeGreaterThan(0);
    const reasons = Object.fromEntries(c.notCounted.map((x) => [x.code, x.count]));
    expect(reasons.ALREADY_CREDITED).toBeGreaterThan(0);
    expect(reasons.DUPLICATE).toBeGreaterThan(0);
    expect(reasons.ENTITY_NOT_IN_SET).toBeGreaterThan(0); // non-European contacts
    // Only 2027 contacts by G4OED, each once.
    expect(r.toSend.every((q) => q.date.startsWith('2027') && (q.station ?? 'G4OED') === 'G4OED')).toBe(true);
    expect(r.toSend.length).toBe(c.inWindow);
  });

  it('merges with current winners: a second preview of the same log adds nothing', () => {
    const first = run(bootstrap());
    // Feed the first preview's outcome back as the "current winners" by re-running with them.
    const b = bootstrap();
    const all = previewLogWinners(b);
    const second = run(bootstrap({ winners: all, scores: first.contests[0]!.scoreAfter }));
    expect(second.contests[0]!.newCredits).toBe(0);
    expect(second.contests[0]!.scoreAfter).toEqual(first.contests[0]!.scoreAfter);
  });

  it('holds contests the entrant cannot score in', () => {
    const notEligible = run(bootstrap({ entry: { status: null, eligible: false, declarationsNeeded: [] } }));
    expect(notEligible.contests[0]).toMatchObject({ held: 'not-eligible', newCredits: 0 });
    expect(notEligible.toSend).toEqual([]);
    const incomplete = run(bootstrap({ entry: { status: null, eligible: true, declarationsNeeded: ['power'] } }));
    expect(incomplete.contests[0]).toMatchObject({ held: 'incomplete', newCredits: 0 });
    expect(incomplete.toSend.length).toBeGreaterThan(0);
  });
});

/** The winners the server would hold after this log: the preview's merged state, rebuilt via the engine. */
function previewLogWinners(b: Bootstrap) {
  const cc = compileContest(b.contests[0]!.rules, assembleRefData({ countryTable: table, countryVersion: '2027-01-15', lists: [members, invited] }));
  const r = run(b);
  const cands = r.toSend.flatMap((q) => {
    const n = normalizeQso(q);
    if (!n.ok) return [];
    const s = resolveStation(n.qso, { callsign: 'G4OED', aliases: [] });
    if (!s.ok) return [];
    return mapQso(
      cc,
      enrichQso(cc, { qso: n.qso, stationCall: s.stationCallsign, stationSource: s.source, fingerprint: qsoFingerprint(n.qso, s.stationBase) }),
      context,
    );
  });
  return [...winnersOf(cands).values()];
}
