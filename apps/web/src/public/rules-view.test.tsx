/** 023 T014: the rules page shows a contest's letter values as an accessible list, grouped by value, with the example. */
import { render, screen, within } from '@testing-library/react';
import { compileContest, renderRules, type Contest, type RefData } from '@worked-all/rules-engine';
import { assembleRefData } from '@worked-all/refdata';
import { describe, expect, it } from 'vitest';
import { RulesView } from './rules-view.js';

const SCRABBLE: Record<string, number> = {
  A: 1,
  B: 3,
  C: 3,
  D: 2,
  E: 1,
  F: 4,
  G: 2,
  H: 4,
  I: 1,
  J: 8,
  K: 5,
  L: 1,
  M: 3,
  N: 1,
  O: 1,
  P: 3,
  Q: 10,
  R: 1,
  S: 1,
  T: 1,
  U: 1,
  V: 4,
  W: 4,
  X: 8,
  Y: 4,
  Z: 10,
};

const contest: Contest = {
  schema: 'worked-all/contest@1',
  id: 'letters',
  title: 'Letters',
  period: { start: '2027-01-01T00:00:00Z', end: '2028-01-01T00:00:00Z', uploadsCloseAt: '2028-01-05T00:00:00Z' },
  entry: { entrants: 'anyone' },
  contacts: { bands: 'all', modes: 'all' },
  entity: { of: 'call', label: 'callsign' },
  countOncePer: ['entity', 'date', 'hour', 'minute', 'band', 'mode'],
  points: { value: { fn: 'letterValues', of: 'call', values: SCRABBLE } },
  aggregate: { kind: 'sum' },
  leaderboards: [{ id: 'overall', title: 'Overall' }],
};
const ref = assembleRefData({ countryTable: { entities: [] } as unknown as RefData['countryTable'], countryVersion: 'none', lists: [] });

describe('RulesView: letter values (023)', () => {
  it('lists the values by group and works the example', () => {
    render(<RulesView view={renderRules(compileContest(contest, ref))} />);
    const how = screen.getByRole('region', { name: 'How you score' });
    expect(within(how).getByText('Each contact scores the letters of the worked callsign, like a Scrabble word:')).toBeTruthy();
    const items = within(how)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(items).toEqual([
      '1 point: A, E, I, L, N, O, R, S, T, U',
      '2 points: D, G',
      '3 points: B, C, M, P',
      '4 points: F, H, V, W, Y',
      '5 points: K',
      '8 points: J, X',
      '10 points: Q, Z',
    ]);
    expect(within(how).getByText('For example, K1ABC = 5 + 1 + 1 + 3 + 3 = 13 points.')).toBeTruthy();
  });
});
