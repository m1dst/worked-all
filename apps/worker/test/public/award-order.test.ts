import { describe, expect, it } from 'vitest';
import { awardsInShowingOrder } from '../../src/public/award-order.js';

const a = (id: string, segment: string | null) => ({ id, segment });

describe('awardsInShowingOrder (owner, 2026-12-13)', () => {
  it('puts period awards first in the rules order, and whole-contest awards last', () => {
    const rules = ['overall', 'jan', 'feb', 'mar', 'apr'];
    const shuffled = [a('apr', 'apr'), a('feb', 'feb'), a('overall', null), a('jan', 'jan'), a('mar', 'mar')];
    expect(awardsInShowingOrder(shuffled, rules).map((x) => x.id)).toEqual(['jan', 'feb', 'mar', 'apr', 'overall']);
  });

  it('keeps the rules order for a contest without periods', () => {
    expect(awardsInShowingOrder([a('silver', null), a('gold', null)], ['gold', 'silver']).map((x) => x.id)).toEqual(['gold', 'silver']);
  });

  it('puts an award the rules no longer list after the listed ones, by id', () => {
    expect(awardsInShowingOrder([a('z', null), a('y', null), a('x', null)], ['x']).map((x) => x.id)).toEqual(['x', 'y', 'z']);
  });
});
