/** 016 T013, T016 (US2, contracts/engine.md §4–6): the `eachValue` bonus and its bonus credits. */
import { describe, expect, it } from 'vitest';
import { enrichQso, explainQso, isBonusKey, mapQso, renderRules, rulesViewToMarkdown, validateContest } from '../../src/index.js';
import { entrant, fullResults, loadFixture, q, scoreFixture, toEngineQso } from '../helpers/fixtures.js';
import { expectGoldenJson } from '../helpers/golden.js';
import { ACTIVATION, candidates, compiled, scoreLog } from '../helpers/parks-peaks.js';
import { FIXTURES, REPO } from '../helpers/fixtures.js';

const cc = compiled(ACTIVATION);
const at = (d: number, h = 12) => `2028-05-${String(d).padStart(2, '0')} ${String(h).padStart(2, '0')}:00`;
const bonusOf = (cs: ReturnType<typeof candidates>) => cs.filter((c) => isBonusKey(c.key));
const ordinaryOf = (cs: ReturnType<typeof candidates>) => cs.filter((c) => !isBonusKey(c.key));

describe('mapQso emits bonus credits', () => {
  it('for a contact with an own reference and no worked reference', () => {
    const cs = candidates(cc, [q('G4AND', at(1), '40m', 'SSB', { myPotaRef: 'GB-0010' })]);
    expect(ordinaryOf(cs)).toEqual([]);
    expect(bonusOf(cs)).toEqual([expect.objectContaining({ board: 'overall', key: '#0|GB-0010', points: 0, dims: { activated: 'GB-0010' }, call: 'G4AND' })]);
  });

  it('for a park-to-park contact, alongside the ordinary credit', () => {
    const cs = candidates(cc, [q('G4AND', at(1), '40m', 'SSB', { potaRef: 'GB-0001', myPotaRef: 'GB-0010' })]);
    expect(ordinaryOf(cs).map((c) => c.key)).toEqual(['GB-0001']);
    expect(bonusOf(cs).map((c) => c.key)).toEqual(['#0|GB-0010']);
  });

  it('an own reference value is key-encoded', () => {
    const cs = candidates(cc, [q('G4AND', at(1), '40m', 'SSB', { mySotaRef: 'G/SP-004' })]);
    expect(bonusOf(cs).map((c) => c.key)).toEqual(['#0|G%2FSP-004']);
  });

  it('not outside the period, for a contact failing the condition, or on an excluded band', () => {
    expect(bonusOf(candidates(cc, [q('G4AND', '2027-12-31 23:00', '40m', 'SSB', { myPotaRef: 'GB-0010' })]))).toEqual([]);
    expect(bonusOf(candidates(cc, [q('DL1ABC', at(1), '40m', 'SSB', { myPotaRef: 'GB-0010' })]))).toEqual([]);
    const twoMetres = compiled({ ...ACTIVATION, contacts: { ...ACTIVATION.contacts, bands: ['40m'] } });
    expect(bonusOf(candidates(twoMetres, [q('G4AND', at(1), '2m', 'FM', { myPotaRef: 'GB-0010' })]))).toEqual([]);
  });

  it('a contact credited to its operator gives that entrant the activation, as its ordinary credit does', () => {
    const eq = toEngineQso(
      {
        call: 'G4AND',
        date: '20280501',
        time: '1200',
        band: '40m',
        mode: 'SSB',
        station: 'GB2PP',
        operator: 'G0TST',
        potaRef: 'GB-0001',
        myPotaRef: 'GB-0010',
      },
      { callsign: 'G0TST', aliases: [] },
    );
    expect(eq.stationSource).toBe('operator');
    const keys = mapQso(cc, enrichQso(cc, eq), entrant('G0TST')).map((c) => c.key);
    expect(keys).toEqual(['GB-0001', '#0|GB-0010']);
    const own = compiled({ ...ACTIVATION, contacts: { ...ACTIVATION.contacts, station: { operatorCredit: false } } });
    expect(mapQso(own, enrichQso(own, eq), entrant('G0TST'))).toEqual([]);
  });

  it('emits nothing extra for a contest without eachValue', () => {
    const plain = compiled({ ...ACTIVATION, bonuses: [] });
    expect(bonusOf(candidates(plain, [q('G4AND', at(1), '40m', 'SSB', { potaRef: 'GB-0001', myPotaRef: 'GB-0010' })]))).toEqual([]);
  });
});

describe('reduceBoard: the activation award', () => {
  const log = [
    q('G4AND', at(1), '40m', 'SSB', { myPotaRef: 'GB-0010' }),
    q('M0KYB', at(2), '40m', 'SSB', { myPotaRef: 'GB-0010' }),
    q('G4XYZ', at(3, 15), '2m', 'FM', { mySotaRef: 'G/SP-004', potaRef: 'GB-0001' }),
  ];
  it('two places give one award of 10 points', () => {
    const { score } = scoreLog(cc, log);
    expect(score.bonuses).toEqual([{ kind: 'eachValue', label: 'Places activated: 2', points: 10, at: Date.UTC(2028, 4, 3, 15) / 1000 }]);
    expect(score.total).toBe(11);
  });
  it('entities and credits exclude bonus credits', () => {
    const { score } = scoreLog(cc, log);
    expect(score.entities).toBe(1);
    expect(score.credits).toBe(1);
  });
  it('reachedAt includes the award', () => {
    const { score } = scoreLog(cc, [q('G4XYZ', at(1), '2m', 'FM', { potaRef: 'GB-0001' }), q('G4AND', at(4), '40m', 'SSB', { myPotaRef: 'GB-0010' })]);
    expect(score.reachedAt).toBe(Date.UTC(2028, 4, 4, 12) / 1000);
  });
  it('the earliest contact from a place takes the activation', () => {
    const { winners } = scoreLog(cc, log);
    expect([...winners.values()].filter((c) => c.key === '#0|GB-0010').map((c) => c.call)).toEqual(['G4AND']);
  });
  it('no own reference, no award', () => {
    expect(scoreLog(cc, [q('G4AND', at(1), '40m', 'SSB', { potaRef: 'GB-0001' })]).score.bonuses).toEqual([]);
  });
});

describe('documents without eachValue are unchanged', () => {
  it('wae-2027 scores to its hand-computed results, with no bonus credit', () => {
    const file = new URL('contests/presets/wae-2027.json', REPO);
    const f = loadFixture('wae-2027', file);
    expectGoldenJson(fullResults(f), new URL('wae-2027/expected.json', FIXTURES));
    const c = compiled(f.contest);
    for (const e of f.entrants) expect(bonusOf(candidates(c, f.logs.get(e.entrantId) ?? [], e))).toEqual([]);
  });
});

describe('eachValue validation', () => {
  const errs = (doc: unknown) => {
    const r = validateContest(doc);
    return r.ok ? [] : r.errors.map((e) => e.code);
  };
  it('refuses of: "entity" and an unknown of', () => {
    expect(errs({ ...ACTIVATION, bonuses: [{ kind: 'eachValue', of: 'entity', points: 5, label: 'X' }] })).toContain('INVALID_VALUE');
    expect(errs({ ...ACTIVATION, bonuses: [{ kind: 'eachValue', of: 'activatd', points: 5, label: 'X' }] })).toContain('UNKNOWN_DIMENSION');
  });
  it('refuses it with the segments aggregate and with bingo', () => {
    const segmented = {
      ...ACTIVATION,
      period: {
        ...ACTIVATION.period,
        segments: [{ id: 'h1', title: 'H1', start: '2028-01-01T00:00:00Z', end: '2028-07-01T00:00:00Z', rules: { countOncePer: ['entity'] } }],
      },
      leaderboards: [{ id: 'overall', title: 'Overall', aggregate: { kind: 'segments' } }],
    };
    expect(errs(segmented)).toContain('INVALID_VALUE');
    const bingo = {
      ...ACTIVATION,
      entity: { of: 'ref', label: 'reference', validSet: { values: Array.from({ length: 30 }, (_, i) => `GB-${String(i).padStart(4, '0')}`) } },
      bingo: { size: 3, points: { line: 1, fullHouse: 5 } },
      aggregate: { kind: 'bingo' },
    };
    expect(errs(bingo)).toContain('INVALID_VALUE');
  });
});

describe('isBonusKey', () => {
  it('is true for bonus keys and false for an ordinary key whose value had a #', () => {
    expect(isBonusKey('#0|GB-0002')).toBe(true);
    expect(isBonusKey(encodeURIComponent('#A'))).toBe(false);
    expect(isBonusKey('GB-0001')).toBe(false);
  });
});

describe('eachValue in explanations and rules text', () => {
  const explain = (log: ReturnType<typeof q>[], i: number) => {
    const { winners } = scoreLog(cc, log);
    return explainQso(cc, enrichQso(cc, log[i]!), entrant('G0TST'), winners)[0]!.message;
  };
  it('a contact earning a bonus credit says so', () => {
    expect(explain([q('G4AND', at(1), '40m', 'SSB', { potaRef: 'GB-0001', myPotaRef: 'GB-0002' })], 0)).toBe(
      'Counts: GB-0001 (park), 1 point. Also counts towards Places activated (GB-0002).',
    );
  });
  it('a later contact from the same place says it was already counted', () => {
    const log = [q('G4AND', at(1), '40m', 'SSB', { myPotaRef: 'GB-0002' }), q('M0KYB', at(2), '40m', 'SSB', { myPotaRef: 'GB-0002' })];
    expect(explain(log, 1)).toContain('Places activated: GB-0002 already counted from 1 May 2028 at 12:00 UTC.');
  });
  it('the rules page states the bonus', () => {
    const md = rulesViewToMarkdown(renderRules(cc));
    expect(md).toContain(
      'Places activated: you earn 5 points for each different value of your own park reference (MY_POTA_REF), or if none your own WWFF reference (MY_WWFF_REF), or if none your own summit reference (MY_SOTA_REF), from contacts that meet the contact rules above. Each counts once.',
    );
  });
});

describe('the parks-peaks-2028 fixture (contracts/preset.md)', () => {
  it('awards the places activated worked out by hand', () => {
    const file = new URL('contests/presets/parks-peaks-2028.json', REPO);
    const { scores } = scoreFixture(loadFixture('parks-peaks-2028', file));
    const awards = (call: string) => scores.overall![call]!.bonuses.map((b) => [b.label, b.points]);
    expect(awards('G0TST')).toEqual([['Places activated: 3', 15]]);
    expect(awards('M0KYB')).toEqual([['Places activated: 2', 10]]);
    expect(awards('G4AND')).toEqual([]);
  });
});

/** 016 T029 (SC-004): an organiser builds a WWFF-only scheme with an activation bonus from the building blocks. */
describe('a WWFF-only scheme from the building blocks', () => {
  it('parks-2028 with entity wwffRef and eachValue on myWwffRef validates and scores as worked by hand', () => {
    const parks = loadFixture('parks-2028', new URL('contests/presets/parks-2028.json', REPO)).contest;
    const doc = {
      ...parks,
      id: 'wwff-2028',
      title: 'Worked All WWFF 2028',
      entry: { entrants: 'anyone' },
      entity: { of: 'wwffRef', label: 'WWFF area' },
      bonuses: [{ kind: 'eachValue', of: 'myWwffRef', points: 3, label: 'WWFF areas activated' }],
    };
    const r = validateContest(doc);
    expect(r.ok ? r.warnings : r.errors).toEqual([]);
    const c = compiled(doc);
    // By hand: GFF-0001 worked from GFF-0050 (1 + 3), then GFF-0001 again from GFF-0051 (0 + 3) = 7.
    const { score } = scoreLog(c, [
      q('G4AND', at(1), '40m', 'SSB', { wwffRef: 'GFF-0001', myWwffRef: 'GFF-0050' }),
      q('M0KYB', at(2), '40m', 'SSB', { wwffRef: 'GFF-0001', myWwffRef: 'GFF-0051' }),
    ]);
    expect(score.total).toBe(7);
    expect(score.bonuses.map((b) => b.label)).toEqual(['WWFF areas activated: 2']);
  });
});
