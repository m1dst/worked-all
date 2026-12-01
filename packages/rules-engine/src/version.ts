/**
 * Engine version (constitution III: a new primitive bumps it). Part of every compiled contest's
 * cache key, so results from different engine versions are never mixed.
 *
 * 0.1.0  US1–US7 vocabulary.
 * 0.2.0  aggregate.groupMultiplier (ADR-0006).
 * 0.3.0  builtin prefixInitials includes 1 (1A, 1S: 34 initials); radio-kit accepts special-event
 *        callsigns and treats an "RR73" locator as none (club decisions, 2026-12-01, 002 T087).
 */
export const ENGINE_VERSION = '0.3.0';
