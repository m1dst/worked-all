# Quickstart: validating Callsign Bingo and Per-Segment Rules (011)

Nothing here touches a real Cloudflare account.

## Automated gates

| Command | Proves |
|---|---|
| `npm test` | **engine:** validation of both primitives; `bingoCard` and `cardLines` against golden cards; map and reduce for `segments` and `bingo`; explanations; rules text; both presets against their golden results and rules text; every existing preset unchanged (SC-001); the property test extended to both (SC-003); cards identical in Node, workerd and jsdom for 1,000 callsigns (SC-002).<br>**Worker:** migration 0007; seed creation only at publish; never revealed before close (every route scanned, SC-004); cards stored once; entrant, rules and cards endpoints; amendment refusal; backup and restore keep seeds.<br>**commands:** `contest cards`, `contest preview` and `contest publish` with Bingo.<br>**web:** the card view, months list, verifier and playground cards |
| `npm run test:e2e` | the card and verifier pages in both themes at phone and desktop widths (axe, keyboard; SC-007) |
| `npm run bench` | 500-contact batches against `bingo-2028` and `monthly-2028` within the Free plan's CPU budget (SC-005) |

## Scenarios

1. **Monthly:**
   - `contest new --from monthly-2028 --id monthly-2029`, then preview it with the fixture logs;
   - each month's board ranks on its own rules, and the Year board sums them;
   - in the playground the same.
2. **Bingo:** register `bingo-2028` as a draft locally.
   - `contest cards bingo-2028` refuses: no seed yet.
   - Publish: the fingerprint is printed and shown on the rules page.
   - Upload the fixture logs as two entrants: their cards and marks show; a completed row is
     announced.
3. **Reveal:**
   - with the test clock before uploads close, no response holds the seed;
   - after, the rules page and `/contests/:id/cards` show it, "Check the fingerprint" passes, and
     `contest cards --verify` exits 0.
4. **Amend:** amending `bingo.size` of the published contest is refused.
5. **Restore:** back up, restore into a fresh local database, and `contest cards --verify` still
   exits 0.

Record the evidence in `checklists/requirements.md`.
