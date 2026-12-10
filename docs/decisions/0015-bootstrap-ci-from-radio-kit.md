# ADR-0015: Setup, deploy and CI from radio-kit ops; the private kit until release

**Status:** Accepted · **Date:** 2026-12-03 · **Spec:** 009 FR-015–FR-017, FR-016a · **Research:** 009 R1, R2, R9

## Context
Worked All needs War Machines' kind of tooling: a guided setup, a non-interactive deploy, a
doctor and CI checks. Constitution VI says shared tooling lives once, in radio-kit. radio-kit is
private by the owner's choice, and constitution II says no club's installation may depend on a
service operated by the authors.

## Decision
- The product-neutral parts are in radio-kit `ops`, re-derived from War Machines' scripts (which
  stay unchanged): account and D1 lookup, secrets, deploy, the time-travel bookmark
  (`cloudflare.ts`), config rendering, version and build ids, smoke waits, git helpers, and the
  migration, portability and rollback-note checks. Every function takes a `WranglerRunner`, so
  tests use a scripted fake account.
- Worked All keeps its steps, wording, config template, portability rules and smoke checks in
  `scripts/ops/`.
- One committed template (`wrangler.jsonc.example`) renders the production, development and e2e
  configs; rendered files and the installation manifest are git-ignored.
- **The private kit:** while it is private, a read-only token serves only the owner's repository,
  CI and SDARC's installation. Other clubs install once radio-kit is public or published: a
  release condition (FR-016a), not an exception to constitution II. *Update 2026-12-10:* radio-kit
  is public; CI and every installation fetch it with no token.

## Alternatives rejected
- **Vendoring the kit into Worked All**: two copies (constitution VI).
- **Amending constitution II** to allow a temporary dependency on the authors: weakens a promise
  to clubs.
- **Copying War Machines' scripts**: two copies again.

## Consequences
- Fork pull requests can't run CI until the kit is public (GitHub gives forks no secrets); the
  guard says so.
- CI passes only once the kit's commits are pushed (the owner's step).
- War Machines can adopt the kit's ops modules when its owner chooses.
