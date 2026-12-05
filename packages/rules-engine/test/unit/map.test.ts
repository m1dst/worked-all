import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, evaluateQso, mapQso } from '../../src/index.js';
import type { Contest, EngineQso } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';
import { SCRABBLE } from '../helpers/scrabble.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef();
const me = entrant('G0TST');

function outcome(contest: Contest, eq: EngineQso) {
  const cc = compileContest(contest, ref);
  const r = evaluateQso(cc, enrichQso(cc, eq), me)[0]!;
  return r.ok ? r.credit.key : r.code;
}

describe('mapQso: contact filter (FR-010)', () => {
  it('period start is inclusive, end is exclusive (UTC)', () => {
    expect(outcome(wae, q('DL1ABC', '2027-01-01 00:00:00', '20m', 'CW'))).toBe('DL|20m|CW');
    expect(outcome(wae, q('DL1ABC', '2026-12-31 23:59:59', '20m', 'CW'))).toBe('OUTSIDE_PERIOD');
    expect(outcome(wae, q('DL1ABC', '2027-11-30 23:59:59', '20m', 'CW'))).toBe('DL|20m|CW');
    expect(outcome(wae, q('DL1ABC', '2027-12-01 00:00:00', '20m', 'CW'))).toBe('OUTSIDE_PERIOD');
  });
  it('bands and modes', () => {
    const c: Contest = { ...wae, contacts: { ...wae.contacts, bands: ['20m', '40m'], modes: ['CW', 'SSB'] } };
    expect(outcome(c, q('DL1ABC', '2027-03-01 12:00', '80m', 'CW'))).toBe('BAND_EXCLUDED');
    expect(outcome(c, q('DL1ABC', '2027-03-01 12:00', '20m', 'FT8'))).toBe('MODE_EXCLUDED');
    expect(outcome(c, q('DL1ABC', '2027-03-01 12:00', '20m', 'SSB'))).toBe('DL|20m|VOICE');
  });
  it('propagation exclude and only (missing PROP_MODE means a direct contact)', () => {
    const direct: Contest = { ...wae, contacts: { ...wae.contacts, propagation: { exclude: ['RPT', 'SAT', 'INTERNET', 'ECH'] } } };
    expect(outcome(direct, q('DL1ABC', '2027-03-01 12:00', '2m', 'FM', { propMode: 'RPT' }))).toBe('PROPAGATION_EXCLUDED');
    expect(outcome(direct, q('DL1ABC', '2027-03-01 12:00', '2m', 'FM'))).toBe('DL|2m|VOICE');
    const sat: Contest = { ...wae, contacts: { ...wae.contacts, propagation: { only: ['SAT'] } } };
    expect(outcome(sat, q('DL1ABC', '2027-03-01 12:00', '2m', 'FM'))).toBe('PROPAGATION_EXCLUDED');
    expect(outcome(sat, q('DL1ABC', '2027-03-01 12:00', '2m', 'FM', { propMode: 'SAT' }))).toBe('DL|2m|VOICE');
  });
  it('station rules: excluded stations, operator credit', () => {
    const viaClub = q('DL1ABC', '2027-03-01 12:00', '20m', 'CW', { station: 'G8SRC', operator: 'G0TST' });
    expect(viaClub.stationSource).toBe('operator');
    expect(outcome(wae, viaClub)).toBe('STATION_EXCLUDED');
    const contestCall = q('DL1ABC', '2027-03-01 12:00', '20m', 'CW', { station: 'M1T', operator: 'G0TST' });
    expect(outcome(wae, contestCall)).toBe('DL|20m|CW');
    const noOperatorCredit: Contest = { ...wae, contacts: { ...wae.contacts, station: { operatorCredit: false } } };
    expect(outcome(noOperatorCredit, contestCall)).toBe('STATION_EXCLUDED');
  });
  it('where predicate and valid set', () => {
    expect(outcome(wae, q('UA9ABC', '2027-03-01 12:00', '20m', 'CW'))).toBe('ENTITY_NOT_IN_SET');
    expect(outcome(wae, q('ZZ9ZZ', '2027-03-01 12:00', '20m', 'CW'))).toBe('ENTITY_UNKNOWN');
    const c: Contest = { ...wae, contacts: { ...wae.contacts, where: { cqZone: { eq: 14 } } } };
    expect(outcome(c, q('OE1ABC', '2027-03-01 12:00', '20m', 'CW'))).toBe('FILTER_NOT_MET');
  });
});

describe('mapQso: credit keys (research R3) and points', () => {
  it('canonical, percent-encoded keys in countOncePer order', () => {
    expect(outcome(wae, q('GM3ZET', '2027-03-01 12:00', '20m', 'CW'))).toBe('GM%2Fs|20m|CW');
    expect(outcome(wae, q('IT9ABC', '2027-03-01 12:00', '6m', 'DMR'))).toBe('IT9|6m|VOICE');
  });
  it('emits at most one candidate per board with the points and dimensions', () => {
    const cc = compileContest(wae, ref);
    const credits = mapQso(cc, enrichQso(cc, q('DL1ABC', '2027-03-01 12:00', '20m', 'FT8')), me);
    expect(credits).toHaveLength(1);
    expect(credits[0]).toMatchObject({ board: 'overall', key: 'DL|20m|DATA', points: 1, dims: { entity: 'DL', band: '20m', modeGroup: 'DATA' } });
  });
  it('a missing key dimension is FIELD_MISSING', () => {
    const squares: Contest = { ...wae, entity: { of: 'grid4', label: 'square' }, countOncePer: ['entity'] };
    expect(outcome(squares, q('DL1ABC', '2027-03-01 12:00', '20m', 'CW'))).toBe('FIELD_MISSING');
    expect(outcome(squares, q('DL1ABC', '2027-03-01 12:00', '20m', 'CW', { grid: 'JO62' }))).toBe('JO62');
  });
});

describe('mapQso: letter-value points (023 T009, ADR-0023)', () => {
  const scrabble: Contest = {
    ...wae,
    entity: { of: 'call', label: 'callsign' },
    countOncePer: ['entity', 'date', 'hour', 'minute', 'band', 'mode'],
    points: {
      value: { fn: 'letterValues', of: 'call', values: SCRABBLE },
      multipliers: [
        { when: { day: { eq: 31 } }, times: 2, label: 'The 31st' },
        { when: { all: [{ hour: { eq: 0 } }, { minute: { eq: 0 } }] }, times: 3, label: 'Midnight' },
      ],
    },
  };
  const credit = (contest: Contest, eq: EngineQso) => {
    const cc = compileContest(contest, ref);
    const r = evaluateQso(cc, enrichQso(cc, eq), me)[0]!;
    if (!r.ok) throw new Error(r.code);
    return r.credit;
  };

  it('scores the worked call: 13 plain, 26 doubled, 39 tripled, and ×3 (not ×6) when both match', () => {
    expect(credit(scrabble, q('K1ABC', '2027-03-10 12:00', '20m', 'CW')).points).toBe(13);
    expect(credit(scrabble, q('K1ABC', '2027-03-31 12:00', '20m', 'CW'))).toMatchObject({ points: 26, multiplierLabel: 'The 31st' });
    expect(credit(scrabble, q('K1ABC', '2027-03-10 00:00', '20m', 'CW'))).toMatchObject({ points: 39, multiplierLabel: 'Midnight' });
    expect(credit(scrabble, q('K1ABC', '2027-03-31 00:00', '20m', 'CW'))).toMatchObject({ points: 39, multiplierLabel: 'Midnight' });
  });

  it('scores the /P of the full call, or only the base call', () => {
    expect(credit(scrabble, q('DL1ABC/P', '2027-03-10 12:00', '20m', 'CW')).points).toBe(2 + 1 + 1 + 1 + 3 + 3 + 3);
    const base: Contest = { ...scrabble, points: { value: { fn: 'letterValues', of: 'baseCall', values: SCRABBLE } } };
    expect(credit(base, q('DL1ABC/P', '2027-03-10 12:00', '20m', 'CW')).points).toBe(2 + 1 + 1 + 1 + 3 + 3);
  });
});
