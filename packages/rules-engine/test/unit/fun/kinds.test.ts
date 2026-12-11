/** 026 T005 (research R3, R4): the closed list of fun award kinds and their figure lines. */
import { describe, expect, it } from 'vitest';
import { FUN_KINDS, funFigure, isFunKind } from '../../../src/index.js';

describe('FUN_KINDS', () => {
  it('lists the 17 kinds in the spec order, with their labels', () => {
    expect(FUN_KINDS.map((k) => [k.id, k.label])).toEqual([
      ['grinder', 'THE GRINDER'],
      ['sniper', 'THE SNIPER'],
      ['long-hauler', 'THE LONG HAULER'],
      ['globetrotter', 'THE GLOBETROTTER'],
      ['never-off-air', 'NEVER OFF AIR'],
      ['lucky-charm', 'LUCKY CHARM'],
      ['night-owl', 'NIGHT OWL'],
      ['marathon', 'THE MARATHON'],
      ['iron-streak', 'IRON STREAK'],
      ['band-hopper', 'BAND HOPPER'],
      ['mode-master', 'MODE MASTER'],
      ['zone-ranger', 'ZONE RANGER'],
      ['grid-collector', 'GRID COLLECTOR'],
      ['island-hopper', 'ISLAND HOPPER'],
      ['miles-per-watt', 'MILES PER WATT'],
      ['club-spirit', 'CLUB SPIRIT'],
      ['wordsmith', 'WORDSMITH'],
    ]);
  });

  it('only the Sniper is won by the lowest measure', () => {
    expect(FUN_KINDS.filter((k) => k.lowerWins).map((k) => k.id)).toEqual(['sniper']);
  });

  it('recognises kind ids', () => {
    expect(isFunKind('grinder')).toBe(true);
    expect(isFunKind('wordsmith')).toBe(true);
    expect(isFunKind('Grinder')).toBe(false);
    expect(isFunKind('lifetime-grinder')).toBe(false);
  });
});

describe('funFigure', () => {
  it("writes the owner's examples exactly", () => {
    expect(funFigure('grinder', 18534)).toBe('18,534 QSOs');
    expect(funFigure('sniper', 114, { periods: 11, periodsAreMonths: true })).toBe('11 scoring months from just 114 QSOs');
    expect(funFigure('long-hauler', 19159, { country: 'New Zealand' })).toBe('19,159 km to New Zealand');
    expect(funFigure('globetrotter', 240)).toBe('240 countries worked');
    expect(funFigure('never-off-air', 304)).toBe('QSOs on 304 different days');
    expect(funFigure('lucky-charm', 35)).toBe('35% of QSOs on a bonus');
  });

  it('writes the other kinds', () => {
    expect(funFigure('night-owl', 234)).toBe('234 QSOs between midnight and 5 am');
    expect(funFigure('marathon', 1007, { day: '2026-03-28' })).toBe('1,007 QSOs on 28 March');
    expect(funFigure('iron-streak', 57)).toBe('57 days on air in a row');
    expect(funFigure('band-hopper', 14)).toBe('14 bands');
    expect(funFigure('mode-master', 7)).toBe('7 modes');
    expect(funFigure('zone-ranger', 41)).toBe('41 CQ zones');
    expect(funFigure('grid-collector', 1024)).toBe('1,024 grid squares');
    expect(funFigure('island-hopper', 164)).toBe('164 islands');
    expect(funFigure('miles-per-watt', 1844)).toBe('1,844 km per watt');
    expect(funFigure('club-spirit', 25)).toBe('25 QSOs with club members');
    expect(funFigure('wordsmith', 135)).toBe('135 points from one QSO');
  });

  it('handles a missing country, periods that are not months, and singulars', () => {
    expect(funFigure('long-hauler', 19159)).toBe('19,159 km');
    expect(funFigure('sniper', 40, { periods: 3, periodsAreMonths: false })).toBe('3 scoring periods from just 40 QSOs');
    expect(funFigure('grinder', 1)).toBe('1 QSO');
    expect(funFigure('band-hopper', 1)).toBe('1 band');
    expect(funFigure('never-off-air', 1)).toBe('QSOs on 1 day');
    expect(funFigure('marathon', 1, { day: '2026-01-01' })).toBe('1 QSO on 1 January');
    expect(funFigure('iron-streak', 1)).toBe('1 day on air in a row');
    expect(funFigure('globetrotter', 1)).toBe('1 country worked');
  });

  it('separates thousands the same way on every platform', () => {
    expect(funFigure('grinder', 1234567)).toBe('1,234,567 QSOs');
    expect(funFigure('grinder', 999)).toBe('999 QSOs');
  });
});
