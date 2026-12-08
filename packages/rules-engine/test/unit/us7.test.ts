/** 002 T050–T055: richer scoring shapes (spec US7, FR-022–FR-026, FR-032). */
import { readFileSync } from 'node:fs';
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { describe, expect, it } from 'vitest';
import {
  checkDeclarationChange,
  compileContest,
  enrichQso,
  evaluateQso,
  mapQso,
  rankBoard,
  reclassify,
  reduceBoard,
  RefDataError,
  renderRules,
  rulesViewToMarkdown,
  winnersOf,
} from '../../src/index.js';
import type { CompiledContest, Contest, EngineQso, EntrantContext, RefData, Score } from '../../src/index.js';
import { entrant, FIXTURES, loadFixture, loadRef, q } from '../helpers/fixtures.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef();
const me = entrant('G0TST');
const score = (cc: CompiledContest, log: EngineQso[], who: EntrantContext = me, board = cc.boards[0]!.id) =>
  reduceBoard(cc, board, winnersOf(log.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), who))).values(), who);
const code = (cc: CompiledContest, eq: EngineQso, who: EntrantContext = me) => {
  const r = evaluateQso(cc, enrichQso(cc, eq), who)[0]!;
  return r.ok ? r.credit.key : r.code;
};
const t = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m - 1, d, h) / 1000;

describe('segments (T050)', () => {
  const doc: Contest = {
    ...wae,
    period: {
      start: '2027-01-01T00:00:00Z',
      end: '2027-10-01T00:00:00Z',
      uploadsCloseAt: '2027-10-05T00:00:00Z',
      segments: [
        { id: 'p1', title: 'Period 1', start: '2027-01-01T00:00:00Z', end: '2027-04-01T00:00:00Z', contacts: { bands: ['160m', '80m', '40m'] } },
        { id: 'p2', title: 'Period 2', start: '2027-05-01T00:00:00Z', end: '2027-10-01T00:00:00Z', contacts: { bands: ['6m', '2m'] } },
      ],
    },
    countOncePer: ['entity', 'segment'],
    leaderboards: [
      { id: 'year', title: 'Whole year', countOncePer: ['entity'] },
      { id: 'p1', title: 'Period 1', segment: 'p1' },
      { id: 'p2', title: 'Period 2', segment: 'p2' },
    ],
  };
  const cc = compileContest(doc, ref);
  it('narrows contacts per period and scopes boards to their period', () => {
    expect(code(cc, q('DL1ABC', '2027-02-01 10:00', '40m', 'CW'))).toBe('DL');
    expect(code(cc, q('DL1ABC', '2027-02-01 10:00', '2m', 'CW'))).toBe('BAND_EXCLUDED');
    const r = evaluateQso(cc, enrichQso(cc, q('DL1ABC', '2027-06-01 10:00', '2m', 'CW')), me);
    expect(r.map((x) => (x.ok ? x.credit.key : x.code))).toEqual(['DL', 'OUTSIDE_PERIOD', 'DL|p2']);
  });
  it('contacts in a gap between periods count only on whole-contest boards', () => {
    const r = evaluateQso(cc, enrichQso(cc, q('DL1ABC', '2027-04-15 10:00', '20m', 'CW')), me);
    expect(r.map((x) => (x.ok ? x.credit.key : x.code))).toEqual(['DL', 'OUTSIDE_PERIOD', 'OUTSIDE_PERIOD']);
    expect(enrichQso(cc, q('DL1ABC', '2027-04-15 10:00', '20m', 'CW')).values.segment).toBeUndefined();
  });
  it('the same country counts again in a later period, but once on the whole-year board', () => {
    const log = [q('DL1ABC', '2027-02-01 10:00', '40m', 'CW'), q('DL1ABC', '2027-06-01 10:00', '2m', 'CW')];
    expect(score(cc, log, me, 'year').total).toBe(1);
    expect(score(cc, log, me, 'p1').total).toBe(1);
    expect(score(cc, log, me, 'p2').total).toBe(1);
  });
});

describe('aggregates and points (T051, T052)', () => {
  it('best 1 per month with distance points (spec US7 AS2)', () => {
    const doc: Contest = {
      ...wae,
      entity: { of: 'call', label: 'station' },
      countOncePer: ['entity'],
      points: { value: { fn: 'distanceKm' } },
      aggregate: { kind: 'best', per: ['month'], take: 1 },
    };
    const cc = compileContest(doc, ref);
    const log = [
      q('DL1ABC', '2027-03-01 10:00', '20m', 'CW', { grid: 'JO62', myGrid: 'IO91' }), // ≈ 962 km
      q('F5ABC', '2027-03-02 10:00', '20m', 'CW', { grid: 'JN18', myGrid: 'IO91' }), // shorter
      q('OE1ABC', '2027-04-02 10:00', '20m', 'CW', { grid: 'JN88', myGrid: 'IO91' }),
    ];
    const s = score(cc, log);
    const dl = enrichQso(cc, log[0]!).values.distanceKm as number;
    const oe = enrichQso(cc, log[2]!).values.distanceKm as number;
    expect(s.total).toBe(dl + oe);
    expect(s.credits).toBe(3);
    expect(s.reachedAt).toBe(t(2027, 4, 2, 10));
  });
  it('distanceBands uses whole steps', () => {
    const cc = compileContest({ ...wae, points: { value: { fn: 'distanceBands', km: 100 } } }, ref);
    const eq = q('DL1ABC', '2027-03-01 10:00', '20m', 'CW', { grid: 'JO62', myGrid: 'IO91' });
    expect(mapQso(cc, enrichQso(cc, eq), me)[0]!.points).toBe(Math.floor((enrichQso(cc, eq).values.distanceKm as number) / 100));
  });
  it('count of distinct entities ignores other key dimensions', () => {
    const cc = compileContest({ ...wae, aggregate: { kind: 'count', of: 'entity' } }, ref);
    const s = score(cc, [
      q('DL1ABC', '2027-03-01 10:00', '20m', 'CW'),
      q('DL1ABC', '2027-03-01 11:00', '40m', 'CW'),
      q('F5ABC', '2027-03-05 10:00', '20m', 'CW'),
    ]);
    expect(s).toMatchObject({ total: 2, entities: 2, credits: 3, reachedAt: t(2027, 3, 5, 10) });
  });
  it('× distinct multiplies the total by the number of distinct values', () => {
    const cc = compileContest({ ...wae, aggregate: { kind: 'sum', times: { distinct: 'band' } } }, ref);
    const s = score(cc, [
      q('DL1ABC', '2027-03-01 10:00', '20m', 'CW'),
      q('F5ABC', '2027-03-01 11:00', '20m', 'CW'),
      q('I1ABC', '2027-03-02 10:00', '40m', 'CW'),
    ]);
    expect(s.total).toBe(3 * 2);
  });
  it('multipliers: the largest applies, or all when stacked, with labels', () => {
    const multipliers = [
      { when: { weekday: { eq: 'SUN' } }, times: 2, label: 'Sunday double' },
      { when: { band: { eq: '6m' } }, times: 3, label: '6m treble' },
    ];
    const sunday6m = q('DL1ABC', '2027-03-07 10:00', '6m', 'CW');
    const single = compileContest({ ...wae, points: { value: 1, multipliers } }, ref);
    expect(mapQso(single, enrichQso(single, sunday6m), me)[0]).toMatchObject({ points: 3, multiplierLabel: '6m treble' });
    const stacked = compileContest({ ...wae, points: { value: 1, multipliers, stack: true } }, ref);
    expect(mapQso(stacked, enrichQso(stacked, sunday6m), me)[0]).toMatchObject({ points: 6, multiplierLabel: 'Sunday double + 6m treble' });
  });
});

describe('bonuses (T053)', () => {
  const values = { values: ['IO91', 'IO92', 'JO01'] };
  const squares: Contest = { ...wae, entity: { of: 'grid4', label: 'square', validSet: values }, countOncePer: ['entity'] };
  const sq = (grid: string, at: string, band = '20m') => q('G4ABC', at, band, 'CW', { grid });
  it('completeSet: added once, at the completing QSO (spec US7 AS1)', () => {
    const cc = compileContest({ ...squares, bonuses: [{ kind: 'completeSet', points: 10, label: 'All squares' }] }, ref);
    const s = score(cc, [sq('IO91', '2027-03-01 10:00'), sq('IO92', '2027-03-02 10:00'), sq('JO01', '2027-03-03 10:00'), sq('IO91', '2027-03-04 10:00')]);
    expect(s.total).toBe(13);
    expect(s.bonuses).toEqual([{ kind: 'completeSet', label: 'All squares', points: 10, at: t(2027, 3, 3, 10) }]);
    expect(s.completedAt).toBe(t(2027, 3, 3, 10));
    expect(score(cc, [sq('IO91', '2027-03-01 10:00')]).bonuses).toEqual([]);
  });
  it('completeSet per band: once for each band completed', () => {
    const cc = compileContest(
      { ...squares, countOncePer: ['entity', 'band'], bonuses: [{ kind: 'completeSet', points: 5, per: 'band', label: 'Band set' }] },
      ref,
    );
    const s = score(cc, [sq('IO91', '2027-03-01 10:00'), sq('IO92', '2027-03-01 11:00'), sq('JO01', '2027-03-01 12:00'), sq('IO91', '2027-03-02 10:00', '2m')]);
    expect(s.bonuses.map((b) => [b.label, b.points])).toEqual([['Band set (20m)', 5]]);
    expect(s.total).toBe(4 + 5);
  });
  it('a country-file set completes when every member entity is worked', () => {
    const cc = compileContest({ ...wae, countOncePer: ['entity'], bonuses: [{ kind: 'completeSet', points: 100, label: 'All Europe' }] }, ref);
    const eu = ref.countryTable.entities.filter((e) => e.continent === 'EU');
    const calls: Record<string, string> = {
      G: 'G4ABC',
      GM: 'GM4ABC',
      GW: 'GW4ABC',
      GI: 'GI4ABC',
      'GM/s': 'GM3ZET',
      EI: 'EI2ABC',
      DL: 'DL1ABC',
      F: 'F5ABC',
      I: 'I1ABC',
      IT9: 'IT9ABC',
      EA: 'EA3ABC',
      PA: 'PA0ABC',
      ON: 'ON4ABC',
      OE: 'OE1ABC',
      SP: 'SP2ABC',
      OK: 'OK1ABC',
      UA: 'UA3ABC',
    };
    const log = eu.map((e, i) => q(calls[e.primaryPrefix]!, `2027-03-${String(i + 1).padStart(2, '0')} 10:00`, '20m', 'CW'));
    expect(score(cc, log).bonuses).toHaveLength(1);
    expect(score(cc, log.slice(1)).bonuses).toHaveLength(0);
  });
  it('firstToComplete goes to the earliest completer, in rank', () => {
    const cc = compileContest(
      {
        ...squares,
        bonuses: [
          { kind: 'completeSet', points: 10, label: 'All squares' },
          { kind: 'firstToComplete', points: 50, label: 'First to finish' },
        ],
      },
      ref,
    );
    const base = (id: string, completedAt: number | undefined): Score => ({
      entrantId: id,
      board: 'overall',
      total: 13,
      breakdown: {},
      entities: 3,
      bonuses: [],
      reachedAt: completedAt ?? null,
      credits: 3,
      ...(completedAt ? { completedAt } : {}),
    });
    const st = rankBoard(cc, 'overall', [base('A', t(2027, 5, 1)), base('B', t(2027, 4, 1)), base('C', undefined)]);
    expect(st.map((x) => [x.entrantId, x.rank, x.score.total])).toEqual([
      ['B', 1, 63],
      ['A', 2, 13],
      ['C', 3, 13],
    ]);
    expect(st[0]!.score.bonuses.at(-1)).toMatchObject({ kind: 'firstToComplete', points: 50 });
  });
  it('workedList: bonus for working everyone on a list, optionally per band', () => {
    const clubRef = loadRef([{ name: 'club-stations', version: '1', entries: [{ value: 'G4SDR' }, { value: 'G8SRC' }] }]);
    const doc: Contest = {
      ...wae,
      entity: { of: 'baseCall', label: 'station' },
      contacts: { ...wae.contacts, station: { operatorCredit: true } },
      countOncePer: ['entity', 'band'],
    };
    const once = compileContest({ ...doc, bonuses: [{ kind: 'workedList', list: 'club-stations', points: 20, label: 'Club stations' }] }, clubRef);
    const log = [q('G4SDR', '2027-03-01 10:00', '20m', 'CW'), q('G8SRC/P', '2027-03-02 10:00', '20m', 'CW'), q('G4SDR', '2027-03-03 10:00', '2m', 'FM')];
    expect(score(once, log).bonuses.map((b) => [b.label, b.points, b.at])).toEqual([['Club stations', 20, t(2027, 3, 2, 10)]]);
    const perBand = compileContest(
      { ...doc, bonuses: [{ kind: 'workedList', list: 'club-stations', points: 5, per: 'band', label: 'Club stations' }] },
      clubRef,
    );
    expect(score(perBand, log).bonuses.map((b) => b.label)).toEqual(['Club stations (20m)']);
  });
});

describe('entry: declarations, custom fields, membership (T054)', () => {
  const declared: Contest = {
    ...wae,
    entry: { ...wae.entry, declarations: [{ id: 'power', label: 'Power category', options: ['10W', '50W', '100W', '400W'], lock: 'on-first-upload' }] },
  };
  it('checkDeclarationChange enforces the lock and the options (spec US7 AS3)', () => {
    const cc = compileContest(declared, ref);
    const fresh = entrant('G0TST');
    expect(checkDeclarationChange(cc, fresh, { power: '10W' })).toEqual([]);
    expect(checkDeclarationChange(cc, fresh, { power: '5W' }).map((i) => i.code)).toEqual(['DECLARATION_UNKNOWN_OPTION']);
    const uploaded = entrant('G0TST', { declarations: { power: '10W' }, firstUploadAt: t(2027, 2, 1) });
    expect(checkDeclarationChange(cc, uploaded, { power: '100W' }).map((i) => i.code)).toEqual(['DECLARATION_LOCKED']);
    expect(checkDeclarationChange(cc, uploaded, { power: '10W' })).toEqual([]);
    const free = compileContest({ ...declared, entry: { ...declared.entry, declarations: [{ ...declared.entry.declarations![0]!, lock: 'never' }] } }, ref);
    expect(checkDeclarationChange(free, uploaded, { power: '100W' })).toEqual([]);
  });
  it('custom fields: collected, validated against their set, and required where they apply', () => {
    const counties: Contest = {
      ...wae,
      customFields: [
        { id: 'county', label: 'County', validSet: { values: ['WILTSHIRE', 'BERKSHIRE'] }, required: true, appliesWhen: { country: { in: ['G', 'GW'] } } },
      ],
      entity: { of: 'custom.county', label: 'county', validSet: { values: ['WILTSHIRE', 'BERKSHIRE'] } },
      countOncePer: ['entity'],
    };
    const cc = compileContest(counties, ref);
    expect(code(cc, q('G4ABC', '2027-03-01 10:00', '2m', 'FM', { custom: { county: 'wiltshire' } }))).toBe('WILTSHIRE');
    expect(code(cc, q('G4ABC', '2027-03-01 10:00', '2m', 'FM'))).toBe('FIELD_MISSING');
    expect(code(cc, q('G4ABC', '2027-03-01 10:00', '2m', 'FM', { custom: { county: 'Narnia' } }))).toBe('FIELD_MISSING');
    const notApplicable = compileContest({ ...counties, entity: { of: 'country', label: 'country' }, countOncePer: ['entity'] }, ref);
    expect(code(notApplicable, q('DL1ABC', '2027-03-01 10:00', '2m', 'FM'))).toBe('DL');
    expect(code(notApplicable, q('G4ABC', '2027-03-01 10:00', '2m', 'FM'))).toBe('FIELD_MISSING');
  });
  it('station rules apply to every entrant: no listener exemption (D12, 004 T019)', () => {
    const cc = compileContest({ ...wae, contacts: { ...wae.contacts, station: { operatorCredit: false, excludeStations: ['G8SRC'] } } }, ref);
    const viaClubCall = q('DL1ABC', '2027-03-01 10:00', '20m', 'CW', { station: 'G8SRC', operator: 'G0TST' }, 'G0TST');
    expect(code(cc, viaClubCall, entrant('G0TST'))).toBe('STATION_EXCLUDED');
  });
  it('membership is evaluated at QSO time by default, or now', () => {
    const lists = loadRef([
      {
        name: 'members',
        version: '1',
        entries: [
          { value: 'M0NEW', validFrom: t(2027, 6, 1) },
          { value: 'G3OLD', validTo: t(2027, 3, 1) },
        ],
      },
    ]);
    const doc: Contest = {
      ...wae,
      entity: { of: 'baseCall', label: 'member' },
      countOncePer: ['entity'],
      contacts: { ...wae.contacts, where: { isMember: { eq: true } } },
    };
    const atQso = compileContest(doc, lists);
    expect(code(atQso, q('M0NEW', '2027-02-01 10:00', '2m', 'FM'))).toBe('FILTER_NOT_MET');
    expect(code(atQso, q('G3OLD', '2027-02-01 10:00', '2m', 'FM'))).toBe('G3OLD');
    const now = compileContest({ ...doc, entry: { ...doc.entry, membershipAt: 'now' } }, lists);
    expect(code(now, q('M0NEW', '2027-02-01 10:00', '2m', 'FM'))).toBe('M0NEW');
    expect(code(now, q('G3OLD', '2027-02-01 10:00', '2m', 'FM'))).toBe('FILTER_NOT_MET');
  });
  it('propPath is DIRECT unless the log gives a propagation mode', () => {
    const cc = compileContest({ ...wae, contacts: { ...wae.contacts, where: { propPath: { in: ['DIRECT', 'RPT'] } } } }, ref);
    expect(enrichQso(cc, q('DL1ABC', '2027-03-01 10:00', '2m', 'FM')).values.propPath).toBe('DIRECT');
    expect(enrichQso(cc, q('DL1ABC', '2027-03-01 10:00', '2m', 'FM', { propMode: 'ECH' })).values.propPath).toBe('ECH');
  });
});

describe('reference data policy and reclassify (T055, FR-032)', () => {
  const ctyText = readFileSync(new URL('_shared/cty-test.dat', FIXTURES), 'utf8');
  const withFile = (text: string): RefData => {
    const table = parseCountryFile(text, { source: 'x' });
    return { countryTable: table, countryVersion: table.version!.date, lists: {} };
  };
  // A later file that moves R9 (European Russia overrides aside) to Europe and adds a new exact call.
  const newer = withFile(
    ctyText.replace('=VER20261130', '=VER20270301').replace('R9,R0,UA9,UA0(19)[34];', 'R0,UA9,UA0(19)[34];').replace('    R,U,UA;', '    R,U,UA,R9;'),
  );
  it('scores state the reference data versions they used', () => {
    const cc = compileContest(wae, ref);
    expect(score(cc, []).versions).toEqual({ country: '2026-11-30', lists: {} });
  });
  it('a pinned contest refuses a different country-file version', () => {
    const pinned: Contest = { ...wae, referenceData: { countryFile: 'pinned', countryFileVersion: '2026-11-30' } };
    expect(() => compileContest(pinned, ref)).not.toThrow();
    expect(() => compileContest(pinned, newer)).toThrow(RefDataError);
  });
  it('reclassify finds exactly the QSOs whose credits change', () => {
    const before = compileContest(wae, ref);
    const after = compileContest(wae, newer);
    expect(reclassify(before, after, q('R9ABC', '2027-03-01 10:00', '20m', 'CW'), me)).toBe(true);
    expect(reclassify(before, after, q('DL1ABC', '2027-03-01 10:00', '20m', 'CW'), me)).toBe(false);
    expect(reclassify(before, after, q('UA9ABC', '2027-03-01 10:00', '20m', 'CW'), me)).toBe(false);
  });
});

describe('rules text for US7 primitives (T062)', () => {
  it('describes best-of totals, counts, distinct multipliers, bonuses, distance points and the country-file policy', () => {
    const md = (c: Contest) => rulesViewToMarkdown(renderRules(compileContest(c, ref)));
    expect(md({ ...wae, aggregate: { kind: 'best', per: ['month'], take: 1 } })).toContain('Only your best credit per month counts towards your score.');
    expect(md({ ...wae, aggregate: { kind: 'count', of: 'entity' } })).toContain('Your score is the number of different countries you work.');
    expect(md({ ...wae, aggregate: { kind: 'sum', times: { distinct: 'band' } } })).toContain('multiplied by the number of different bands');
    expect(md({ ...wae, bonuses: [{ kind: 'completeSet', points: 50, label: 'All Europe' }] })).toContain(
      'All Europe: 50 bonus points for working every country',
    );
    expect(md({ ...wae, points: { value: { fn: 'distanceKm' } } })).toContain('1 point per kilometre');
    expect(md(wae)).toContain('the latest country file is used until uploads close');
    expect(md({ ...wae, referenceData: { countryFile: 'pinned', countryFileVersion: '2026-11-30' } })).toContain(
      'country file version 2026-11-30 is used throughout',
    );
  });
});
