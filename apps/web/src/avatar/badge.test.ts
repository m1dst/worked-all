import { describe, expect, it } from 'vitest';
import { BADGE_COLOURS, badgeOf } from './badge.js';

describe('badgeOf', () => {
  it('uses the last three characters of the base callsign', () => {
    expect(badgeOf('M0ABC').text).toBe('ABC');
    expect(badgeOf('m0abc').text).toBe('ABC');
    expect(badgeOf('EA8/M0ABC').text).toBe('ABC');
    expect(badgeOf('M0ABC/P').text).toBe('ABC');
    expect(badgeOf('EA8/M0ABC/P').text).toBe('ABC');
    expect(badgeOf('G0TST').text).toBe('TST');
    expect(badgeOf('2E0XYZ').text).toBe('XYZ');
  });

  it('shows the whole callsign when it is shorter, and copes with anything', () => {
    expect(badgeOf('K1').text).toBe('K1');
    expect(badgeOf('').text).toBe('?');
    expect(badgeOf('  ').text).toBe('?');
    expect(badgeOf('<b>').text).toBe('B');
  });

  it('gives a callsign the same colour every time, from the base callsign, spread over all eight', () => {
    expect(badgeOf('M0ABC').colour).toBe(badgeOf('M0ABC').colour);
    expect(badgeOf('M0ABC/P').colour).toBe(badgeOf('M0ABC').colour);
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add(badgeOf(`M${i % 10}A${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + ((i * 7) % 26))}`).colour);
    expect(seen.size).toBe(BADGE_COLOURS);
    for (const c of seen) expect(c).toBeGreaterThanOrEqual(0);
  });
});
