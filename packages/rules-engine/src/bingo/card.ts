/**
 * Callsign Bingo cards (011, ADR-0018; research R3). A card is a pure function of the frozen draw
 * set, the contest's injected seed, the entrant's callsign and the card definition (constitution
 * IV: randomness only from an injected deterministic seed). The PRNG is radio-kit's seeded,
 * 32-bit-integer generator, so every platform draws the same card.
 */
import { Prng } from '@sdarc/radio-kit/random';
import { compileValidSet, RefDataError, type CompiledContest } from '../compile/compile.js';
import type { Contest } from '../schema/types.js';
import type { RefData } from '../types.js';

/** The free centre square. */
export const CARD_FREE = 'FREE';

/**
 * The seed previews and the playground draw cards with, before a contest has its real seed (011).
 * Never stored (a stored seed is 32 hex characters), so preview cards can't be mistaken for real ones.
 */
export const PREVIEW_SEED = 'PREVIEW-SEED';

/** The draw set: the valid set's members, sorted canonically. Frozen with the seed when the contest is published. */
export function bingoMembers(cc: CompiledContest): string[] {
  if (!cc.bingo) throw new Error(`Contest ${cc.contest.id} has no Bingo card.`);
  const members = cc.validSet?.members;
  if (!members) throw new RefDataError('A Bingo card needs an enumerable entity.validSet.');
  return [...members].map(String).sort();
}

/**
 * The draw set from the document and only the reference data its valid set reads (a list's
 * snapshot, or the country table for a country-file filter): what a publish freezes with the seed.
 * Equal to `bingoMembers(compileContest(contest, ref))`.
 */
export function bingoDrawSet(contest: Contest, ref: RefData): string[] {
  const vs = contest.entity.validSet;
  const members = vs ? compileValidSet(vs, contest.entity.of, ref, () => undefined).members : null;
  if (!members) throw new RefDataError('A Bingo card needs an enumerable entity.validSet.');
  return [...members].map(String).sort();
}

/**
 * The entrant's card: size² targets row by row, CARD_FREE at the centre when the card has one.
 * `cc` is a compiled contest, or just `{ contest, bingo: bingoDefinition(contest) }`.
 */
export function bingoCard(members: readonly string[], cc: Pick<CompiledContest, 'contest' | 'bingo'>, seed: string, callsign: string): string[] {
  const b = cc.bingo;
  if (!b) throw new Error(`Contest ${cc.contest.id} has no Bingo card.`);
  if (!seed) throw new Error('A Bingo card needs a seed.');
  const cells = b.size * b.size;
  const needed = cells - (b.freeCentre ? 1 : 0);
  const pool = [...new Set(members)].sort();
  if (pool.length < needed) throw new RefDataError(`BINGO_SET_TOO_SMALL: a ${b.size}×${b.size} card needs ${needed} targets, but the set has ${pool.length}.`);
  const key = `worked-all-bingo|${cc.contest.id}|${seed}|${callsign.trim().toUpperCase()}|${b.definitionKey}`;
  const drawn = new Prng(key).shuffle(pool).slice(0, needed);
  if (b.freeCentre) drawn.splice(Math.floor(cells / 2), 0, CARD_FREE);
  return drawn;
}

export interface CardLine {
  kind: 'row' | 'column' | 'diagonal';
  /** 1-based row or column; for diagonals 1 = top-left to bottom-right (↘), 2 = top-right to bottom-left (↙). */
  index: number;
}

/** Positions (0-based, row by row) of every line on a card of `size`. */
export function linePositions(size: number, diagonals: boolean): { line: CardLine; cells: number[] }[] {
  const out: { line: CardLine; cells: number[] }[] = [];
  for (let r = 0; r < size; r++) out.push({ line: { kind: 'row', index: r + 1 }, cells: Array.from({ length: size }, (_, c) => r * size + c) });
  for (let c = 0; c < size; c++) out.push({ line: { kind: 'column', index: c + 1 }, cells: Array.from({ length: size }, (_, r) => r * size + c) });
  if (diagonals) {
    out.push({ line: { kind: 'diagonal', index: 1 }, cells: Array.from({ length: size }, (_, i) => i * size + i) });
    out.push({ line: { kind: 'diagonal', index: 2 }, cells: Array.from({ length: size }, (_, i) => i * size + (size - 1 - i)) });
  }
  return out;
}

/** The completed lines of a card, given the marked targets (CARD_FREE always counts as marked). */
export function cardLines(card: readonly string[], marked: ReadonlySet<string>, size: number, diagonals: boolean): CardLine[] {
  const isMarked = (i: number) => card[i] === CARD_FREE || marked.has(card[i]!);
  return linePositions(size, diagonals)
    .filter((l) => l.cells.every(isMarked))
    .map((l) => l.line);
}

/** "Row 2", "Column 4", "Diagonal ↘". */
export function lineName(l: CardLine): string {
  return l.kind === 'diagonal' ? `Diagonal ${l.index === 1 ? '↘' : '↙'}` : `${l.kind === 'row' ? 'Row' : 'Column'} ${l.index}`;
}
