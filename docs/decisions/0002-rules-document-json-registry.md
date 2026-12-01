# ADR-0002: Rules documents are JSON, defined by one descriptor registry

**Status:** Accepted · **Date:** 2026-12-01 · **Spec:** 002 (research R1)

## Context
Every contest must be data (constitution III), and the rules page must never disagree with the
scoring. Off-the-shelf validators (Ajv, Zod) give generic messages and add runtime weight.

## Decision
Rules documents are JSON (`"schema": "worked-all/contest@1"`). The vocabulary is defined once in
TypeScript as a descriptor registry (fields, operators, dimensions, functions, aggregates,
bonuses, tie-breaks, patterns). That registry drives the validator, the generated JSON Schema, the
evaluator, and the en-GB rules-text renderer.

## Consequences
One place to add a primitive, plus a coverage test that every descriptor has a description. No
runtime dependencies. YAML authoring can be added later as a converter to JSON.
