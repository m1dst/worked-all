# ADR-0016: The rules playground scores in the browser, with the engine unchanged

**Status:** Accepted · **Date:** 2026-12-03 · **Spec:** 010 FR-006, FR-017–FR-021 · **Research:** 010 R1, R2, R7, R9

## Context
Designing a scheme means trying a rules document against a few logs many times. Scoring on the
Worker would spend Free-plan CPU and send logs to the server. The product also rules out a web
admin (WORKED_ALL_SPEC §1), and drafts belong to the organiser until registered (008).

## Decision
- **The page:** a public page, `/playground`, in its own chunk. It scores in a dedicated Web
  Worker. The scoring core is pure and uses only the engine's own functions, the way the golden
  harness does. A test proves it equals every preset's hand-computed results and rules text.
- **The server:** two cached, read-only GETs. One gives the current reference-data versions
  (names and versions, no list entries); the other gives published contests' documents (never
  drafts).
- **Drafts** live only in:
  - the browser (one kept draft);
  - share links (the document compressed into the link's fragment);
  - a downloaded file;
  - locally, under `data/private/contests/`, through `npm run playground`. That is a small server
    bound to 127.0.0.1 with Host and Origin checks.
- **Shared helpers move to one place:** 008's line diff and year moving go into the engine
  package; the pure ranking and reduce helpers move out of D1-bound Worker modules.

## Alternatives rejected
- **Scoring on the Worker:** it spends CPU, and logs would leave the browser.
- **A code-editor library:** about 120 KB for a tool used a few times a year. A native textarea is
  accessible as it is.
- **Server-stored drafts or pastes:** they need storage, retention and moderation, and add a write
  path on the site.
- **`wrangler dev` for the local playground:** it needs migrations and a country import first.

## Consequences
- The playground is a preview: nothing it computes is stored or trusted (constitution IV).
- A scheme the engine can't express is still an engine feature. The playground adds no scoring
  behaviour.
