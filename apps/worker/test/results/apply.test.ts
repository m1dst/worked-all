/** 007 T012 (FR-009, FR-010; research R5): judges' points and disqualifications, applied at read time. */
import { describe, expect, it } from 'vitest';
import { adjust, isActive, type AdjustmentRow } from '../../src/results/apply.js';

const row = (player_id: number, total: number) => ({ player_id, total, callsign: `G${player_id}` });
const a = (over: Partial<AdjustmentRow>): AdjustmentRow => ({
  id: 1,
  player_id: 1,
  kind: 'points',
  board: 'overall',
  amount: 5,
  phase: 'judging',
  published_in: null,
  undone_at: null,
  ...over,
});

describe('adjust', () => {
  it('adds each board’s points as a separate figure, never below zero', () => {
    const rows = [row(1, 10), row(2, 4)];
    const out = adjust('overall', rows, [
      a({ amount: 5 }),
      a({ id: 2, amount: -3 }),
      a({ id: 3, player_id: 2, amount: -10 }),
      a({ id: 4, board: 'cw', amount: 100 }),
    ]);
    expect(out).toEqual([
      { player_id: 1, total: 12, callsign: 'G1', adjustment: 2 },
      { player_id: 2, total: 0, callsign: 'G2', adjustment: -10 },
    ]);
  });

  it('drops entrants disqualified from the board or from the contest', () => {
    const rows = [row(1, 10), row(2, 8), row(3, 6)];
    const out = adjust('overall', rows, [
      a({ kind: 'disqualify', amount: null, board: 'overall' }),
      a({ id: 2, player_id: 2, kind: 'disqualify', amount: null, board: null }),
      a({ id: 3, player_id: 3, kind: 'disqualify', amount: null, board: 'cw' }),
    ]);
    expect(out.map((r) => r.player_id)).toEqual([3]);
    expect(out[0]!.adjustment).toBe(0);
  });

  it('ignores undone adjustments and unpublished corrections; counts published ones', () => {
    expect(isActive(a({ undone_at: 5 }))).toBe(false);
    expect(isActive(a({ phase: 'correction' }))).toBe(false);
    expect(isActive(a({ phase: 'correction', published_in: 2 }))).toBe(true);
    const out = adjust(
      'overall',
      [row(1, 10)],
      [a({ undone_at: 5 }), a({ id: 2, phase: 'correction' }), a({ id: 3, phase: 'correction', published_in: 2, amount: 1 })],
    );
    expect(out[0]).toMatchObject({ total: 11, adjustment: 1 });
  });

  it('never mutates its input', () => {
    const rows = [row(1, 10)];
    const adjs = [a({})];
    const copy = JSON.stringify([rows, adjs]);
    adjust('overall', rows, adjs);
    expect(JSON.stringify([rows, adjs])).toBe(copy);
  });
});
