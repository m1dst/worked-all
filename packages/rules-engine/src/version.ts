/**
 * Engine version (constitution III: a new primitive bumps it). Part of every compiled contest's
 * cache key, so results from different engine versions are never mixed.
 *
 * 0.1.0  US1–US7 vocabulary.
 * 0.2.0  aggregate.groupMultiplier (ADR-0006).
 * 0.3.0  builtin prefixInitials includes 1 (1A, 1S: 34 initials); radio-kit accepts special-event
 *        callsigns and treats an "RR73" locator as none (club decisions, 2026-12-01, 002 T087).
 * 0.4.0  short-wave listener entry withdrawn: `entry.swl` and the `swl` entrant field removed
 *        (decision D12, ADR-0010, 004 T021); `checkEntry` added (004 T022).
 * 0.5.0  segment upload deadlines: a contact first stored at or after its segment's
 *        `uploadsCloseAt` doesn't count (`EngineQso.receivedAt`); `explainAwards` (007 T007, T008).
 * 0.6.0  per-segment rules and the `segments` aggregate (ADR-0017); Callsign Bingo: `bingo`, the
 *        `bingo` aggregate, `EntrantContext.card`, `NOT_ON_CARD` (ADR-0018) (011).
 * 0.7.0  the `suffixLetter` field (ADR-0019) (012). An entity missing for a field the country file
 *        doesn't give is explained by naming the field.
 * 0.8.0  `firstOf` dimensions, the own-reference fields (`myPotaRef`, `mySotaRef`, `myWwffRef`),
 *        reference lists (the first of a comma-separated list counts), and the `eachValue` bonus
 *        with its bonus credits (ADR-0022) (016).
 * 0.9.0  `letterValues` points (ADR-0023); `secretBonuses`, `withSecrets` and `Credit.secretRef`
 *        (ADR-0024); the `dayFromMonthEnd` field, `leaderboards[].callsignTiles` and the bonus rule
 *        pool and draw (ADR-0025) (023).
 */
export const ENGINE_VERSION = '0.9.0';
