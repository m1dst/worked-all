/** 002 T046: every explanation code, in precedence order, with en-GB messages (spec US5, FR-060). */
import { describe, expect, it } from 'vitest';
import { compileContest, enrichQso, explainQso, mapQso, winnersOf, withSecrets } from '../../src/index.js';
import type { Contest, EngineQso, EntrantContext, SecretScope } from '../../src/index.js';
import { entrant, loadFixture, loadRef, q } from '../helpers/fixtures.js';
import { SCRABBLE } from '../helpers/scrabble.js';
import { secretContest, secretsFile } from '../helpers/secrets.js';

const wae = loadFixture('wae-core').contest;
const ref = loadRef();
const me = entrant('G0TST', { group: 'SWINDON' });

function explain(c: Contest, eq: EngineQso, who: EntrantContext = me, history: EngineQso[] = []) {
  const cc = compileContest(c, ref);
  const winners = winnersOf([...history, eq].flatMap((x) => mapQso(cc, enrichQso(cc, x), who)));
  return explainQso(cc, enrichQso(cc, eq), who, winners)[0]!;
}
const msg = (c: Contest, eq: EngineQso, who?: EntrantContext, history?: EngineQso[]) => {
  const e = explain(c, eq, who, history);
  return [e.code, e.message];
};

describe('explanations: one per reason code (contracts/explanations.md)', () => {
  it('ENTRANT_NOT_ELIGIBLE', () => {
    const c: Contest = {
      ...wae,
      entry: { ...wae.entry, groups: { label: 'Club', from: 'list-group' } },
      leaderboards: [{ id: 'andover', title: 'Andover', entrants: { group: { eq: 'ANDOVER' } } }],
    };
    expect(msg(c, q('DL1ABC', '2027-03-01 10:00', '20m', 'CW'))).toEqual([
      'ENTRANT_NOT_ELIGIBLE',
      "You're not in this table (Andover): it's open only if your club is ANDOVER.",
    ]);
  });
  it('OUTSIDE_PERIOD', () => {
    expect(msg(wae, q('DL1ABC', '2026-12-31 23:59', '20m', 'CW'))).toEqual([
      'OUTSIDE_PERIOD',
      'Made on 31 December 2026 at 23:59 UTC, outside the contest (1 January 2027 to 30 November 2027).',
    ]);
  });
  it('BAND_EXCLUDED and MODE_EXCLUDED', () => {
    const c: Contest = { ...wae, contacts: { ...wae.contacts, bands: ['20m', '40m'], modes: ['CW', 'SSB'] } };
    expect(msg(c, q('DL1ABC', '2027-03-01 10:00', '80m', 'CW'))).toEqual(['BAND_EXCLUDED', "80m doesn't count here. Counting bands: 20m and 40m."]);
    expect(msg(c, q('DL1ABC', '2027-03-01 10:00', '20m', 'FT8'))).toEqual(['MODE_EXCLUDED', "FT8 doesn't count here. Counting modes: CW and SSB."]);
  });
  it('PROPAGATION_EXCLUDED', () => {
    const c: Contest = { ...wae, contacts: { ...wae.contacts, propagation: { exclude: ['RPT'] } } };
    expect(msg(c, q('DL1ABC', '2027-03-01 10:00', '2m', 'FM', { propMode: 'RPT' }))).toEqual([
      'PROPAGATION_EXCLUDED',
      "Contacts via repeater don't count here.",
    ]);
    const sat: Contest = { ...wae, contacts: { ...wae.contacts, propagation: { only: ['SAT'] } } };
    expect(msg(sat, q('DL1ABC', '2027-03-01 10:00', '2m', 'FM'))).toEqual(['PROPAGATION_EXCLUDED', 'Only contacts via satellite count here.']);
  });
  it('STATION_EXCLUDED', () => {
    expect(msg(wae, q('DL1ABC', '2027-03-01 10:00', '20m', 'CW', { station: 'G8SRC', operator: 'G0TST' }))).toEqual([
      'STATION_EXCLUDED',
      "Contacts made as G8SRC don't count.",
    ]);
    const own: Contest = { ...wae, contacts: { ...wae.contacts, station: { operatorCredit: false } } };
    expect(msg(own, q('DL1ABC', '2027-03-01 10:00', '20m', 'CW', { station: 'M1T', operator: 'G0TST' }))).toEqual([
      'STATION_EXCLUDED',
      "Contacts made as M1T don't count (only contacts made with your own callsign count here).",
    ]);
  });
  it('FIELD_MISSING', () => {
    const squares: Contest = { ...wae, entity: { of: 'grid4', label: 'square' }, countOncePer: ['entity'] };
    expect(msg(squares, q('DL1ABC', '2027-03-01 10:00', '20m', 'CW'))).toEqual([
      'FIELD_MISSING',
      "This needs the worked station's Maidenhead square, which isn't in your log for this contact.",
    ]);
  });
  it('ENTITY_UNKNOWN names the country-file version', () => {
    expect(msg(wae, q('ZZ9ZZ', '2027-03-01 10:00', '20m', 'CW'))).toEqual([
      'ENTITY_UNKNOWN',
      "ZZ9ZZ couldn't be matched to a country (country file 2026-11-30).",
    ]);
  });
  it('FILTER_NOT_MET quotes the rule in English', () => {
    const c: Contest = { ...wae, contacts: { ...wae.contacts, where: { cqZone: { eq: 14 } } } };
    expect(msg(c, q('OE1ABC', '2027-03-01 10:00', '20m', 'CW'))).toEqual(['FILTER_NOT_MET', "Doesn't meet: the worked station's CQ zone is 14."]);
  });
  it('ENTITY_NOT_IN_SET', () => {
    expect(msg(wae, q('UA9ABC', '2027-03-01 10:00', '20m', 'CW'))).toEqual([
      'ENTITY_NOT_IN_SET',
      "Asiatic Russia isn't one of the 17 countries in this contest.",
    ]);
  });
  it('ALREADY_CREDITED names the earlier contact (spec US5 AS1)', () => {
    const first = q('DL1ABC', '2027-02-01 10:00', '20m', 'CW');
    const e = explain(wae, q('DJ5MN', '2027-03-06 10:00', '20m', 'CW'), me, [first]);
    expect([e.code, e.message]).toEqual([
      'ALREADY_CREDITED',
      'Already credited: Germany · 20m · CW was first worked with DL1ABC on 1 February 2027 at 10:00 UTC.',
    ]);
    expect(e.supersededBy).toEqual({ call: 'DL1ABC', qsoAt: Date.UTC(2027, 1, 1, 10) / 1000 });
    expect(e.outcome).toBe('not-counted');
  });
  it('COUNTED, with the credit and points', () => {
    const e = explain(wae, q('MW0ABC', '2027-03-08 12:30', '2m', 'DIGITALVOICE', { submode: 'DMR' }));
    expect([e.code, e.message, e.outcome]).toEqual(['COUNTED', 'Counts: Wales · 2m · Voice, 1 point.', 'counted']);
    expect(e.credit).toEqual({ key: 'GW|2m|VOICE', label: 'Wales · 2m · Voice', points: 1 });
  });
  it('without a winners lookup, a passing contact is reported as counted', () => {
    const cc = compileContest(wae, ref);
    expect(explainQso(cc, enrichQso(cc, q('DL1ABC', '2027-03-01 10:00', '20m', 'CW')), me)[0]!.code).toBe('COUNTED');
  });
});

describe('precedence and visibility', () => {
  it('the first failing check wins: eligibility, then period, then band', () => {
    const c: Contest = {
      ...wae,
      contacts: { ...wae.contacts, bands: ['20m'] },
      leaderboards: [{ id: 'a', title: 'A', entrants: { group: { eq: 'ANDOVER' } } }],
    };
    expect(explain(c, q('DL1ABC', '2026-12-31 10:00', '80m', 'CW')).code).toBe('ENTRANT_NOT_ELIGIBLE');
    expect(explain({ ...c, leaderboards: [{ id: 'a', title: 'A' }] }, q('DL1ABC', '2026-12-31 10:00', '80m', 'CW')).code).toBe('OUTSIDE_PERIOD');
  });
  it('gives one explanation per visible board', () => {
    const cc = compileContest(
      {
        ...wae,
        leaderboards: [
          { id: 'a', title: 'A' },
          { id: 'b', title: 'B', hidden: true },
          { id: 'c', title: 'C' },
        ],
      },
      ref,
    );
    expect(explainQso(cc, enrichQso(cc, q('DL1ABC', '2027-03-01 10:00', '20m', 'CW')), me).map((e) => e.board)).toEqual(['a', 'c']);
  });
});

describe('explanations: letter values (023 T011)', () => {
  const scrabble: Contest = {
    ...wae,
    entity: { of: 'call', label: 'callsign' },
    countOncePer: ['entity', 'date', 'hour', 'minute', 'band', 'mode'],
    points: {
      value: { fn: 'letterValues', of: 'call', values: SCRABBLE },
      multipliers: [{ when: { all: [{ weekday: { eq: 'FRI' } }, { hour: { eq: 17 } }] }, times: 3, label: 'Friday tea time' }],
    },
  };

  it('shows each character’s value and the total', () => {
    expect(explain(scrabble, q('K1ABC', '2027-03-03 12:00', '20m', 'CW')).message).toContain('13 points: K 5 + 1 1 + A 1 + B 3 + C 3 = 13.');
  });

  it('shows the multiplier after the total', () => {
    // 5 March 2027 is a Friday.
    expect(explain(scrabble, q('K1ABC', '2027-03-05 17:30', '20m', 'CW')).message).toContain(
      '39 points: K 5 + 1 1 + A 1 + B 3 + C 3 = 13 × 3 (Friday tea time) = 39.',
    );
  });

  it('gives the bonus size and name for tiles and a badge (owner, 2026-12-14)', () => {
    expect(explain(scrabble, q('K1ABC', '2027-03-03 12:00', '20m', 'CW')).credit?.letters).toEqual({ times: 1 });
    expect(explain(scrabble, q('K1ABC', '2027-03-05 17:30', '20m', 'CW')).credit?.letters).toEqual({ times: 3, bonus: 'Friday tea time' });
  });

  it('gives no letter detail when a contest is not scored by letters', () => {
    expect(explain(wae, q('DL1ABC', '2027-03-03 12:00', '20m', 'CW')).credit?.letters).toBeUndefined();
  });

  it('lists characters that score nothing', () => {
    expect(explain(scrabble, q('K1ABC/P', '2027-03-03 12:00', '20m', 'CW')).message).toContain(
      '16 points: K 5 + 1 1 + A 1 + B 3 + C 3 + P 3 = 16 (/ not scored).',
    );
  });
});

describe('explanations: secret bonuses (023 T026)', () => {
  const merged = withSecrets(secretContest(), secretsFile().scopes);
  const explainAt = (at: string, revealed: SecretScope[] = []) => {
    const cc = compileContest(merged, ref);
    const eq = q('K1ABC', at, '20m', 'CW');
    const winners = winnersOf(mapQso(cc, enrichQso(cc, eq), me));
    return explainQso(cc, enrichQso(cc, eq), me, winners, { revealed }).find((e) => e.board === 'jan')!;
  };

  it('before the reveal: the multiplier, but not the rule', () => {
    // 1 January 2027 is a Friday.
    const e = explainAt('2027-01-01 17:30');
    expect(e.message).toContain('= 13 × 3 (secret bonus) = 39');
    expect(e.message).not.toContain('Friday');
    expect(e.secret).toEqual({ times: 3, revealed: false });
    expect(e.credit?.letters).toEqual({ times: 3, bonus: 'secret bonus' });
  });

  it('after the reveal: the rule’s label and description', () => {
    const e = explainAt('2027-01-01 17:30', [secretsFile().scopes[0]!]);
    expect(e.message).toContain('= 13 × 3 (Friday at five: Fridays from 17:00 to 17:59 UTC) = 39');
    expect(e.secret).toEqual({ times: 3, revealed: true, label: 'Friday at five', description: 'Fridays from 17:00 to 17:59 UTC' });
  });

  it('only the scope that is revealed is named', () => {
    const e = explainAt('2027-01-01 17:30', [secretsFile().scopes[1]!]);
    expect(e.secret).toEqual({ times: 3, revealed: false });
  });
});
