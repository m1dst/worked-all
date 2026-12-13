/**
 * `@worked-all/rules-engine`: pure, deterministic contest scoring
 * (specs/002-contest-rules-engine/contracts/engine-api.md).
 */
export * from './types.js';
export { ENGINE_VERSION } from './version.js';
export type * from './schema/types.js';
export { CONTEST_SCHEMA } from './schema/types.js';
export { charValue, letterValue, type LetterValueResult } from './points/letter-values.js';
export * from './secrets/index.js';
export { BONUS_POOL, BONUS_POOL_VERSION, type BonusCandidate, type BonusTemplate, type TemplateKind } from './bonuses/pool.js';
export { coverage, drawBonuses, drawnScopes, DrawError, type DrawnRule, type DrawOptions, type DrawResult, type DrawSpecItem } from './bonuses/draw.js';
export { rulesHash } from './schema/hash.js';
export { validateContest, type ValidationResult, type ValidateOptions } from './validate/index.js';
export {
  bingoDefinition,
  compileContest,
  RefDataError,
  type BoardRules,
  type CompiledBingo,
  type CompiledBoard,
  type CompiledContest,
  type CompiledRules,
} from './compile/compile.js';
export { bingoCard, bingoDrawSet, bingoMembers, CARD_FREE, PREVIEW_SEED, cardLines, lineName, linePositions, type CardLine } from './bingo/card.js';
export { enrichFields, enrichQso } from './enrich/enrich.js';
export { mapQso, evaluateQso, bonusCredits, isOnBoard, type BoardEvaluation } from './score/map.js';
export { compareCredits, isBonusKey, winnersOf, winnerKey } from './score/merge.js';
export { reduceBoard } from './score/reduce.js';
export { rankBoard, type RankContext } from './score/rank.js';
export { allocateAwards, explainAwards, type AwardDecision, type AwardSkip } from './score/awards.js';
export { reclassify } from './score/reclassify.js';
export { bonusFactor, periodDetail, detailFor, boardDetail, type PeriodDetail, type BestContact } from './score/period-detail.js';
export { checkDeclarationChange, checkEntry } from './compile/entry.js';
export { explainQso, creditLabel, type ExplainOptions, type WinnerLookup } from './explain/explain.js';
export { renderRules, RULES_TEXT_VERSION, type RenderOptions } from './rules-text/render.js';
export { rulesViewToMarkdown } from './rules-text/markdown.js';
export { describePredicate, describeEntrantPredicate } from './rules-text/describe.js';
export { periodBonuses, type PeriodBonus, type RevealedRule } from './rules-text/period-bonuses.js';
export type { Block, RulesSection, RulesView } from './rules-text/view.js';
export { diffLines, lineDiff, type DiffLine } from './rules-text/diff.js';
export { MoveError, moveContest, moveDate, type Moved } from './schema/move.js';

// 026 (ADR-0027): unofficial fun awards
export { FUN_KIND_IDS, FUN_KINDS, funFigure, isFunKind, thousands, type FunFigureDetail, type FunKind, type FunKindId } from './fun/kinds.js';
export {
  funAwards,
  funContext,
  measureEntrant,
  LUCKY_CHARM_MINIMUM,
  type EntrantMeasures,
  type FunEntrantInput,
  type FunKindResult,
  type FunMeasure,
  type FunWinner,
} from './fun/index.js';

// 029 (ADR-0030): Year on the Air
export type {
  ClubContext,
  ClubYear,
  MapPoint,
  MemberBasics,
  MemberInput,
  MemberYear,
  ModeGroups,
  PersonalityId,
  SchemeFigure,
  WrappedPeriod,
} from './wrapped/types.js';
export { ALL_CONTINENTS, MAX_SQUARES, SHORT_BELOW, memberYear, percentileOf, prepareMember, type PreparedMember } from './wrapped/figures.js';
export { CLUB_MIN_MEMBERS, clubContext, clubYear } from './wrapped/club.js';
export { PERSONALITIES, personalityOf } from './wrapped/personality.js';
export { linesFor } from './wrapped/lines.js';
