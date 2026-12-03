# Quickstart: validating the Rules Playground (010)

Nothing here touches a real Cloudflare account. The site-hosted playground is exercised with the
e2e server (local D1, synthetic country file); the local one with `npm run playground`.

## Automated gates

| Command | Proves |
|---|---|
| `npm test` | **scoring:** the playground's core equals every preset's golden `expected.json` (SC-001), in Node, workerd and jsdom.<br>**editor:** the JSON Pointer locator on every preset's paths; share links round-trip, with the over-8,000-character refusal.<br>**storage:** draft storage is tolerant of blocked storage.<br>**comparison:** joins and added/removed boards; `lineDiff` moved with 008's tests intact; `moveContest` moved.<br>**endpoints:** `/playground` and `/contests/:id/document` (drafts not offered; query counts).<br>**local server:** host and origin checks, the drafts folder only.<br>**page:** the jsdom tests for each panel |
| `npm run test:e2e` | **US1–US4 and US6** in Chromium at phone and desktop widths, keyboard only and with axe in both themes (SC-007).<br>**SC-005:** no request carries log data, checked by request interception.<br>**SC-003:** an edit updates within a second |
| `npm run bench` | **SC-002:** 20,000 contacts in 5 logs, three boards, in under 5 s on this machine |
| `npm run build` | the main chunk grows by ≤ 1 KB gzipped (SC-006); the playground is its own chunk |

## Scenarios

1. **A preset, then a mistake (US1):**
   - start from WAE 2027: "Valid", and the rules page is shown;
   - delete a leaderboard an award uses: "1 error", and the issue button moves the cursor
     there;
   - the rules page is marked out of date.
2. **Score (US2):**
   - add the sample logs: three entrants, with standings equal to `expected.json`;
   - open G0TST and explain a contact;
   - remove a band from the draft: the standings update without adding the logs again.
3. **Compare (US3):** compare with the loaded version. Each entrant has two totals and ranks, and
   the rules diff shows the changed line with "+ added" / "− removed".
4. **Keep and hand over (US4):**
   - reload: the draft is restored;
   - copy a share link and open it in a new context: the same document;
   - download it, then `npm run admin -- contest check <file>`: valid, unchanged.
5. **Locally (US5):**
   - `npm run playground -- --no-open`, then open the printed address;
   - the synthetic banner shows (no `.cache/cty.dat`);
   - save a draft as `trial-2028.json`: it appears in `data/private/contests/` and nowhere else;
   - `git status` is clean.
6. **Signed out (US6):** a members-list rule asks for a sign-in or typed members; with typed
   members, scoring works.
7. **Timing (SC-004):** from WAE 2027 to a changed, scored and downloaded draft accepted by
   `contest check`, timed by hand.

Record the evidence in `checklists/requirements.md`.
