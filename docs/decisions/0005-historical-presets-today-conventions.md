# ADR-0005: Historical presets use today's conventions

**Status:** Accepted · **Date:** 2026-12-01 · **Decision:** D11

## Context
Past SDARC schemes used different country lists, mode groupings and tools (online forms, the
SdarcFunctions Azure Functions). Reproducing each one exactly would need scheme-specific data and
code.

## Decision
Each historical preset captures its scheme's intent but uses current data and conventions:
countries and continents from the current AD1C `cty.dat` (as if past contests had used it), and the
current mode groups. Exact reproduction of past results, and parity with SdarcFunctions' lookup,
are not goals. Each preset lists its differences in `text.interpretations`.

## Consequences
Presets are simpler and act as regression tests for the engine. Comparisons with published
historical tables explain differences instead of eliminating them.
