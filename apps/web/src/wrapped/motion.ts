/**
 * 033 (research R3, R5; data-model.md "Card motion"): how each card arrives, which cards end with
 * the finale, and the map's west-to-east sweep bands. The motion itself is CSS (wrapped.css).
 */

export type Transition = 'zoom' | 'sweep' | 'wipe' | 'flip' | 'rise' | 'slide';

/** Card id → how it arrives (forward; going back plays the mirror). */
export const TRANSITION: Record<string, Transition> = {
  hello: 'slide',
  big: 'zoom',
  rhythm: 'rise',
  bands: 'sweep',
  modes: 'sweep',
  world: 'wipe',
  newForYou: 'wipe',
  furthest: 'slide',
  rarest: 'wipe',
  buddy: 'flip',
  grids: 'rise',
  outdoors: 'rise',
  schemes: 'sweep',
  personality: 'flip',
  short: 'slide',
  summary: 'zoom',
  club: 'zoom',
  clubWorld: 'wipe',
  clubBands: 'sweep',
  members: 'rise',
};

export const transitionFor = (id: string): Transition => TRANSITION[id] ?? 'slide';

/** The cards that end a story with the finale (once a visit). */
export const FINALE: ReadonlySet<string> = new Set(['summary', 'members']);

/** 0–23: which 15° band of longitude, west to east, a place falls in. */
export function lonBucket(lon: number): number {
  if (!Number.isFinite(lon)) return 0;
  return Math.max(0, Math.min(23, Math.floor((lon + 180) / 15)));
}
