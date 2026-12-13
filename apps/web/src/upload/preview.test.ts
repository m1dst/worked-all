/** 005 T019: the upload preview (pure; the server-equality check is in apps/worker/test/imports-005.test.ts). */
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { normalizeQso, qsoFingerprint, resolveStation } from '@sdarc/radio-kit/ham';
import { assembleRefData } from '@worked-all/refdata';
import { compileContest, enrichQso, mapQso, winnersOf, type Contest, type EntrantContext } from '@worked-all/rules-engine';
import { describe, expect, it } from 'vitest';
import wae2027 from '../../../../contests/presets/wae-2027.json';
import ctyNewer from '../../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import g4oed1200 from '../../../worker/test/fixtures/logs/g4oed-1200.adi?raw';
import { QSO_EXTENDED_FIELDS } from '@sdarc/radio-kit/ham';
import { MAX_BATCH_BODY_BYTES } from '../../../worker/src/scoring/limits.js';
import { batchSizeFor, MAX_BATCH_BODY_BYTES as PAGE_LIMIT } from './batch-size.js';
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

/** 016 T020 (FR-019, SC-007; research R12): the upload sends every optional field, within the request size limit. */
describe('optional fields reach the upload', () => {
  const f = (name: string, v: string) => `<${name}:${v.length}>${v}`;
  const adif = (extra: Record<string, string>) =>
    'header<EOH>\n' +
    [
      f('CALL', 'DL1ABC'),
      f('QSO_DATE', '20270301'),
      f('TIME_ON', '1200'),
      f('BAND', '20m'),
      f('MODE', 'CW'),
      f('STATION_CALLSIGN', 'G4OED'),
      ...Object.entries(extra).map(([k, v]) => f(k, v)),
    ].join(' ') +
    ' <EOR>\n';
  const preview = (text: string) =>
    previewLog(text, {
      callsign: 'G4OED',
      aliases: [],
      bootstrap: bootstrap(),
      countryTable: table,
      lists: { 'members@1': members, 'invited@0': invited },
      now: NOW,
    });

  it('toSend carries references, locators, satellite and propagation fields as their QsoInput keys', () => {
    const r = preview(
      adif({
        POTA_REF: 'GB-0001',
        WWFF_REF: 'GFF-0001',
        SOTA_REF: 'G/LD-001',
        MY_POTA_REF: 'GB-0010',
        MY_GRIDSQUARE: 'IO91',
        SAT_NAME: 'QO-100',
        PROP_MODE: 'SAT',
      }),
    );
    expect(r.toSend).toHaveLength(1);
    expect(r.toSend[0]).toMatchObject({
      potaRef: 'GB-0001',
      wwffRef: 'GFF-0001',
      sotaRef: 'G/LD-001',
      myPotaRef: 'GB-0010',
      myGrid: 'IO91',
      satName: 'QO-100',
      propMode: 'SAT',
    });
  });

  it('a log without them sends none of those keys', () => {
    const r = preview(adif({}));
    expect(r.toSend).toHaveLength(1);
    for (const k of ['potaRef', 'wwffRef', 'sotaRef', 'myPotaRef', 'myGrid', 'satName', 'propMode']) expect(r.toSend[0], k).not.toHaveProperty(k);
  });

  it('125 worst-case records are sent in requests of at most MAX_BATCH_BODY_BYTES each', () => {
    const full = 'X'.repeat(32);
    const keys = ['call', 'date', 'time', 'band', 'mode', 'submode', 'freq', 'grid', 'station', 'operator', ...QSO_EXTENDED_FIELDS];
    const records = Array.from({ length: 125 }, () => ({ ...Object.fromEntries(keys.map((k) => [k, full])), custom: { 'wae-2027': { [full]: full } } }));
    const size = batchSizeFor(records, 125);
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(125);
    const batchCount = Math.ceil(records.length / size);
    for (let i = 0; i < batchCount; i++) {
      const body = {
        importToken: 'imp-' + '0'.repeat(32),
        batchIndex: i,
        batchCount,
        mode: 'replace',
        scopes: Array.from({ length: 20 }, (_, k) => `contest-${k}-${'x'.repeat(38)}`),
        source: 'L'.repeat(120),
        records: records.slice(i * size, (i + 1) * size),
      };
      expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeLessThanOrEqual(MAX_BATCH_BODY_BYTES);
    }
  });

  it("the page's byte limit is the server's", () => expect(PAGE_LIMIT).toBe(MAX_BATCH_BODY_BYTES));

  it('ordinary records keep the server batch size', () => {
    const r = preview(adif({ POTA_REF: 'GB-0001' }));
    expect(
      batchSizeFor(
        Array.from({ length: 300 }, () => r.toSend[0]),
        125,
      ),
    ).toBe(125);
  });
});

describe('028: the Country column of contacts needing a custom value', () => {
  const withNote = (rules: Contest) =>
    ({ ...rules, customFields: [{ id: 'note', label: 'Note', required: true, validSet: { values: ['A', 'B'] } }] }) as unknown as Contest;

  it('a country contest gives each contact its country and flag', () => {
    const need = run(bootstrap({ rules: withNote(wae2027 as unknown as Contest) })).contests[0]!.needs![0]!;
    const byCall = new Map(need.contacts.map((q) => [q.call, q.country]));
    expect(need.contacts.every((q) => 'country' in q)).toBe(true);
    expect(byCall.get('GM3GD')).toEqual({ name: 'Scotland', flag: 'gb-sct' });
  });

  it('another contest gives none', () => {
    const squares = { ...(wae2027 as unknown as Contest), entity: { of: 'grid4', label: 'square', labelPlural: 'squares' } } as unknown as Contest;
    const need = run(bootstrap({ rules: withNote(squares) })).contests[0]!.needs?.[0];
    expect(need?.contacts.some((q) => 'country' in q) ?? false).toBe(false);
  });
});
