# ADR-0004: A closed vocabulary with named patterns, never free regular expressions

**Status:** Accepted · **Date:** 2026-12-01 · **Spec:** 002 (research R6)

## Context
Rules documents are written by organisers and must never execute code or risk catastrophic
backtracking (constitution III, VII).

## Decision
Predicates use a fixed operator set (`eq ne in notIn inList notInList gte lte between mod present
absent matches`) and combinators `all any not`. `matches` accepts only named patterns from a
registry (`specialEventCall`, `portable`, `mobile`, `maritimeMobile`, `regionalSecondaryLocator`),
whose implementations are reviewed, bounded expressions in engine code. Every operator is total:
a missing value makes comparisons false (and `absent` true), so evaluation never throws.

## Consequences
New matching needs a new named pattern (an engine change with tests), never a document change.
