/** 023 T013 (and T052): validation warnings and errors added with letter values (ADR-0023). */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateContest, type Contest, type Predicate } from '../../src/index.js';
import { REPO } from '../helpers/fixtures.js';

const SCRABBLE: Record<string, number> = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => [c, 1]));
const lv = { fn: 'letterValues' as const, of: 'call' as const, values: SCRABBLE };

function contest(countOncePer: string[], when: unknown, aggregate: Contest['aggregate'] = { kind: 'best', per: ['band'], take: 1 }): Contest {
  return {
    schema: 'worked-all/contest@1',
    id: 'slot-test',
    title: 'Slot test',
    period: { start: '2027-01-01T00:00:00Z', end: '2028-01-01T00:00:00Z', uploadsCloseAt: '2028-01-05T00:00:00Z' },
    entry: { entrants: 'anyone' },
    contacts: { bands: 'all', modes: 'all' },
    entity: { of: 'call', label: 'callsign' },
    countOncePer,
    points: { value: lv, multipliers: [{ when: when as Predicate, times: 2, label: 'Bonus' }] },
    aggregate,
    leaderboards: [{ id: 'overall', title: 'Overall' }],
  };
}
const warnings = (c: Contest) => {
  const r = validateContest(c);
  return r.ok ? r.warnings.map((w) => ({ code: w.code, path: w.path })) : r.errors.map((e) => ({ code: `ERROR ${e.code}`, path: e.path }));
};

describe('MULTIPLIER_FIELD_OUTSIDE_SLOT', () => {
  const SLOT = ['entity', 'date', 'hour', 'minute', 'band', 'mode'];

  it('is silent when every field is in the slot, or derived from one in it', () => {
    expect(warnings(contest(SLOT, { all: [{ hour: { eq: 9 } }, { minute: { eq: 0 } }] }))).toEqual([]);
    expect(
      warnings(
        contest(SLOT, {
          all: [{ weekday: { eq: 'FRI' } }, { day: { eq: 13 } }, { nthWeekdayOfMonth: { eq: 1 } }, { dayFromMonthEnd: { eq: 1 } }, { month: { eq: 2 } }],
        }),
      ),
    ).toEqual([]);
    expect(warnings(contest(SLOT, { any: [{ modeGroup: { eq: 'CW' } }, { bandGroup: { eq: 'VHF' } }, { not: { call: { eq: 'G0ABC' } } }] }))).toEqual([]);
  });

  it('warns for a field outside the slot when only the best credits count', () => {
    expect(warnings(contest(['entity', 'segment'], { weekday: { eq: 'FRI' } }))).toEqual([
      { code: 'MULTIPLIER_FIELD_OUTSIDE_SLOT', path: '/points/multipliers/0/when' },
    ]);
  });

  it('is silent for a sum, where every credit counts anyway', () => {
    expect(warnings(contest(['entity'], { weekday: { eq: 'FRI' } }, { kind: 'sum' }))).toEqual([]);
  });

  it('checks a segment’s own multipliers against its own slot', () => {
    const c = contest(SLOT, { hour: { eq: 1 } });
    c.period.segments = [
      {
        id: 'jan',
        title: 'January',
        start: '2027-01-01T00:00:00Z',
        end: '2027-02-01T00:00:00Z',
        rules: { countOncePer: ['entity', 'segment'], points: { value: lv, multipliers: [{ when: { hour: { eq: 17 } }, times: 3, label: 'X' }] } },
      },
    ];
    c.leaderboards = [{ id: 'year', title: 'The year', aggregate: { kind: 'segments', combine: 'sum' } }];
    expect(warnings(c)).toEqual([{ code: 'MULTIPLIER_FIELD_OUTSIDE_SLOT', path: '/period/segments/0/rules/points/multipliers/0/when' }]);
  });

  it('every preset is silent', () => {
    for (const f of readdirSync(new URL('contests/presets/', REPO)).filter((n) => n.endsWith('.json'))) {
      const r = validateContest(JSON.parse(readFileSync(new URL(`contests/presets/${f}`, REPO), 'utf8')));
      expect(r.ok && r.warnings.filter((w) => w.code === 'MULTIPLIER_FIELD_OUTSIDE_SLOT'), f).toEqual([]);
    }
  });
});

describe('secretBonuses in the contest file (023 T024)', () => {
  const base = () => {
    const c = contest(['entity', 'date', 'hour', 'minute', 'band', 'mode'], { hour: { eq: 1 } }, { kind: 'sum' });
    c.period.segments = [{ id: 'jan', title: 'January', start: '2027-01-01T00:00:00Z', end: '2027-02-01T00:00:00Z' }];
    return c;
  };
  const FP = 'a'.repeat(64);
  const errs = (c: Contest) => {
    const r = validateContest(c);
    return r.ok ? [] : r.errors.map((e) => ({ code: e.code, path: e.path }));
  };

  it('accepts a segment scope and "*"', () => {
    const c = base();
    c.secretBonuses = {
      multipliers: [2, 3],
      commitments: [
        { scope: 'jan', fingerprint: FP },
        { scope: '*', fingerprint: FP },
      ],
    };
    expect(errs(c)).toEqual([]);
  });

  it('refuses an unknown or repeated scope', () => {
    const c = base();
    c.secretBonuses = {
      multipliers: [2],
      commitments: [
        { scope: 'feb', fingerprint: FP },
        { scope: '*', fingerprint: FP },
        { scope: '*', fingerprint: FP },
      ],
    };
    expect(errs(c)).toEqual([
      { code: 'SECRET_SCOPE_UNKNOWN', path: '/secretBonuses/commitments/0/scope' },
      { code: 'DUPLICATE_ID', path: '/secretBonuses/commitments/2/scope' },
    ]);
  });

  it('refuses a points.stack that disagrees with secretBonuses.stack', () => {
    const c = base();
    c.points.stack = true;
    c.secretBonuses = { multipliers: [2], commitments: [] };
    expect(errs(c)).toEqual([{ code: 'SECRET_STACK_CONFLICT', path: '/points/stack' }]);
  });
});

describe('TILES_NEED_LETTER_VALUES (023 T052)', () => {
  const errs = (c: Contest) => {
    const r = validateContest(c);
    return r.ok ? [] : r.errors.map((e) => ({ code: e.code, path: e.path }));
  };
  it('allows tiles on a board scored by letter values', () => {
    const c = contest(['entity'], { hour: { eq: 1 } }, { kind: 'sum' });
    c.leaderboards = [{ id: 'overall', title: 'Overall', callsignTiles: true }];
    expect(errs(c)).toEqual([]);
  });
  it('refuses tiles on a board scored any other way', () => {
    const c = contest(['entity'], { hour: { eq: 1 } }, { kind: 'sum' });
    c.points = { value: 1 };
    c.leaderboards = [{ id: 'overall', title: 'Overall', callsignTiles: true }];
    expect(errs(c)).toEqual([{ code: 'TILES_NEED_LETTER_VALUES', path: '/leaderboards/0/callsignTiles' }]);
  });
});
