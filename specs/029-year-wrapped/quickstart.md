# Quickstart: validating Year on the Air

**Feature**: [spec.md](spec.md) | Contracts: [http.md](contracts/http.md), [cli.md](contracts/cli.md),
[ui.md](contracts/ui.md) | [data-model.md](data-model.md)

## Prerequisites

- radio-kit with `modeGroup` (release v0.7.0, or the local link `../radio-kit` while developing).
- `npm install`; a local database with migrations applied and some uploaded contacts (the e2e
  server's seeded state, or a local dev database after a few uploads).
- For the link-preview picture: `npx playwright install chromium` (already present for e2e).

## 1. The figures are right (engine)

```sh
npx vitest run --project rules-engine wrapped
```

Expect: every card's golden log gives the hand-worked figures (SC-001); the same contacts in any
order give byte-identical JSON; every personality and playful line has a test at its threshold.

## 2. Publish, preview and take down (local)

```sh
npm run admin -- wrapped 2027                     # preview: writes nothing
npm run admin -- wrapped 2027 publish --reason "rehearsal"
npm run admin -- wrapped 2027 off --reason "rehearsal"
```

Expect: the preview lists the members with contacts and their card counts; publish writes
members + 2 rows (SC-003) and two audit rows; `off` removes them.

## 3. Worker behaviour

```sh
npx vitest run --project worker test/wrapped
```

Expect: each `GET /wrapped/:year/:callsign` case in http.md (public, private, alias redirect, the
same `none` for every other case); at most 2 statements; `/wrapped/*` HTML has the Open Graph tags;
`POST /me/wrapped` is CSRF-checked and audited.

## 4. In the browser

```sh
WA_E2E_PORT=8790 npm run test:e2e -- wrapped
```

Expect, on desktop and phone (including 320 px), light and dark: the banner, every card in order,
tap/swipe/keyboard navigation, no automatic advance, reduced motion shows end states, axe finds no
violations on any card, the share picture is a 1080 × 1920 PNG made with no request to another site,
a private story shows "This one's private", and an unknown callsign shows the same page as an
opted-out one.

## 5. The rehearsal

`npm run rehearse` gains a step after judging that publishes 2027 and checks one member's story and
the club card (spec US1 independent test).

## 6. Budget

```sh
npm run build        # main chunk stays ≤ 150 KB; the wrapped chunk is separate
```

And the "## 029 year on the air" section of `docs/FREE_TIER_BUDGET.md` matches what publish printed.
