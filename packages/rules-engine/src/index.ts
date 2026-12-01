/**
 * `@worked-all/rules-engine`: pure, deterministic contest scoring
 * (specs/002-contest-rules-engine/contracts/engine-api.md).
 */
export * from './types.js';
export type * from './schema/types.js';
export { CONTEST_SCHEMA } from './schema/types.js';
export { rulesHash } from './schema/hash.js';
export { compileContest, RefDataError, type CompiledContest, type CompiledBoard } from './compile/compile.js';
export { enrichQso } from './enrich/enrich.js';
export { mapQso, evaluateQso, type BoardEvaluation } from './score/map.js';
export { compareCredits, winnersOf, winnerKey } from './score/merge.js';
export { reduceBoard } from './score/reduce.js';
