/**
 * 036 (ADR-0039): a narrow entry for letter values. First-page web code (the callsign tiles) imports
 * from here, so it doesn't pull the whole engine into the site's main chunk. It only re-exports: the
 * root entry serves the very same functions, so the tiles and the scorer can't drift.
 */
export { charValue, letterValue, type LetterValueResult } from './points/letter-values.js';
export type { LetterValues } from './schema/types.js';
