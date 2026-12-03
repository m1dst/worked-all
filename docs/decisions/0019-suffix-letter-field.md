# ADR-0019: A `suffixLetter` field: the last letter of the worked callsign's suffix

**Status:** Accepted · **Date:** 2026-12-03 · **Spec:** 012 FR-008, FR-009 · **Research:** 012 R1

## Context
WORKED_ALL_SPEC §6 sketches "Alphabet Soup": collect the 26 letters A–Z, each the last letter of
a worked callsign's suffix, once per band. It's a beginner-friendly scheme in which any contact
helps. 011 left it out because the engine has no field for that letter: `prefix` and
`prefixInitial` describe the start of a callsign, nothing its end. Constitution III says a scheme
that can't be expressed is a missing generic primitive, added with an ADR, tests and a version
bump.

## Decision
- **A new field, `suffixLetter`** (group "worked", type string): the last letter after the last
  digit of the worked station's base callsign, as radio-kit's `baseCallsign` gives it. That drops
  /P, /M, /MM, foreign prefixes and other designators the same way everywhere.

  | Callsign | Letter |
  |---|---|
  | G4ABC | C |
  | M0KYB/P | B |
  | F/G4ABC | C |
  | EA8/DL1ABC/P | C |
  | GB2RS | S |
  | GB60ATG | G |
  | 2E0LMI | I |
  | 9A1AA | A |
  | W1AW/4 | W |
  | GB1900 | none |

- **No value** when there is no base call, or no letter after its last digit. radio-kit refuses
  such calls at upload anyway, so in practice only hand-built contacts reach this case.
- **Usable** wherever fields are: as the entity, in conditions, and as a dimension. Alphabet Soup
  uses it as the entity with the 26 letters listed as `values`, so no new built-in set is needed.
- **The rules page** says "Each contact counts for the last letter of the worked callsign's suffix:
  G4ABC counts as C, and M0KYB/P counts as B."
- **Explanations:** a contact whose entity is missing names the missing field ("This contact has no
  value for …"), for any field the country file doesn't give. Country-file entities keep "couldn't
  be matched (country file …)".
- **Engine 0.7.0**; the schema is unchanged (`contest@1`).

## Alternatives rejected
- **A named pattern:** patterns are yes-or-no tests on a callsign, not values to collect.
- **A radio-kit `suffix()` helper:** finding the base call is already the kit's job; the letter is
  one step after it, and only this engine needs it.
- **Collecting every letter of the suffix:** a different scheme. The sketch counts one letter per
  contact.

## Consequences
- **Every earlier preset** scores and reads exactly as before: the field is new, and no document
  used it.
- **`alphabet-2028`** is a preset built on it (012).
