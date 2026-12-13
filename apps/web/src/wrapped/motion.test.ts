/** 033 (research R3, R5): which transition each card gets, the finale cards, the map's sweep bands. */
import { describe, expect, it } from 'vitest';
import { FINALE, TRANSITION, lonBucket, transitionFor } from './motion.js';

const MEMBER = [
  'hello',
  'big',
  'rhythm',
  'bands',
  'modes',
  'world',
  'newForYou',
  'furthest',
  'rarest',
  'buddy',
  'grids',
  'outdoors',
  'schemes',
  'personality',
  'short',
  'summary',
];
const CLUB = ['club', 'clubWorld', 'clubBands', 'members'];

describe('card transitions', () => {
  it('gives every member and club card one of the six transitions', () => {
    for (const id of [...MEMBER, ...CLUB]) expect(['zoom', 'sweep', 'wipe', 'flip', 'rise', 'slide']).toContain(TRANSITION[id]);
  });

  it('follows research R5', () => {
    const expected: Record<string, string> = {
      big: 'zoom',
      club: 'zoom',
      summary: 'zoom',
      bands: 'sweep',
      modes: 'sweep',
      clubBands: 'sweep',
      schemes: 'sweep',
      world: 'wipe',
      clubWorld: 'wipe',
      newForYou: 'wipe',
      rarest: 'wipe',
      personality: 'flip',
      buddy: 'flip',
      rhythm: 'rise',
      grids: 'rise',
      outdoors: 'rise',
      members: 'rise',
      hello: 'slide',
      furthest: 'slide',
      short: 'slide',
    };
    for (const [id, t] of Object.entries(expected)) expect(transitionFor(id), id).toBe(t);
  });

  it('slides an unknown card in', () => {
    expect(transitionFor('unknown')).toBe('slide');
  });

  it('plays the finale on the summary and the club members card only', () => {
    expect([...FINALE].sort()).toEqual(['members', 'summary']);
  });
});

describe('lonBucket', () => {
  it('splits the world into 24 bands from west to east', () => {
    expect(lonBucket(-180)).toBe(0);
    expect(lonBucket(0)).toBe(12);
    expect(lonBucket(-1)).toBe(11);
    expect(lonBucket(179)).toBe(23);
    expect(lonBucket(180)).toBe(23);
  });

  it('clamps values outside the map', () => {
    expect(lonBucket(-500)).toBe(0);
    expect(lonBucket(999)).toBe(23);
    expect(lonBucket(Number.NaN)).toBe(0);
  });
});
