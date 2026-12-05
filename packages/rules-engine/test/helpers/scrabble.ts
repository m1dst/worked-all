/** 023: the Scrabble letter values (as in SDARC's Scrabble 2026), shared by the letter-value tests. */
export const SCRABBLE: Readonly<Record<string, number>> = Object.fromEntries(
  (
    [
      [1, 'AEILNORSTU'],
      [2, 'DG'],
      [3, 'BCMP'],
      [4, 'FHVWY'],
      [5, 'K'],
      [8, 'JX'],
      [10, 'QZ'],
    ] as const
  ).flatMap(([v, letters]) => [...letters].map((c) => [c, v])),
);
