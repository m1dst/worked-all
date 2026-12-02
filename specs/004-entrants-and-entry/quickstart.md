# Quickstart: validating Entrants and Entry (004)

## Prerequisites

- **Node and paths:** Node ≥ 22.12. On Windows, run commands from the upper-case `L:\…` path.
  Vitest's pools can't start from `l:\…`.
- **radio-kit:** the local radio-kit sits beside this repository at `../radio-kit` and has the
  `auth`, `http` and `web` modules ([contracts/kit-modules.md](contracts/kit-modules.md)).
- **Setup:**
  - Run `npm install`, then `npx playwright install chromium` once.
  - Apply the migrations locally: `npm run dev -- --setup-only` writes `wrangler.dev.generated.jsonc`,
    applies the migrations and seeds a club name. Point the CLIs at it with
    `--config wrangler.dev.generated.jsonc`.
  - Load 003's test lists, using the synthetic sheet from 003's quickstart:
    `npm run refdata -- members sync --file <test sheet>` and
    `npm run refdata -- list import invited --group ANDOVER <file> --reason "test"`.

## Automated gates

| Command | Proves |
|---|---|
| `npm test` | Unit tests (refdata, engine incl. D12 removal and `checkEntry`), Workers integration (auth, entries, CLI, migration 0002), web component tests (jsdom) |
| `npm run test:e2e` | Playwright journeys at desktop and 360 px phone widths, axe (WCAG 2.2 AA), keyboard only, no horizontal overflow at 320 px |
| `npm run bench` | Each endpoint ≤ 5 ms CPU in workerd; query counts within budget (SC-009) |
| `npm run typecheck && npm run lint && npm run build` | Strict types, lint, Worker and web production builds |
| `npm run contest -- validate contests/presets/*.json` | Every preset validates after D12; golden scores unchanged (SC-012) |

## Scenarios

1. **Register and sign in (US1)**
   - Start the site with `npm run dev` and open the Vite URL. Register as `g4oed/p`.
   - The key dialog shows a `WA-…` key once, and the browser offers to save it.
   - Continue to the account page.
   - In a private window, sign in with `G4OED` and the key. Then choose "Sign out everywhere"; both
     windows lose their session.
2. **Refusals (US1)**
   - Register `MOIEP`: you get the letter-O hint.
   - Register `SWL1066`: you're told it isn't a callsign (D12).
   - Register `G9ZZZ` in `lists` mode: you get `NOT_ON_LIST`.
   - Register `G4OED` again: you get `CALLSIGN_TAKEN`.
   - Make 21 wrong key attempts for one callsign: the 21st is refused with a retry time.
3. **Enter WAE 2027 (US2)**
   - Run `npm run refdata -- contest register contests/presets/wae-2027.json --status open --reason test`.
   - As M1DST, enter at `/contests/wae-2027/enter`: you get "Entered ✓" with no group.
   - As an Andover callsign: the group is ANDOVER.
   - As G9ZZZ (after `registration mode open`): refused with "You can enter if your callsign is on
     the members list or the invited list."
4. **Declarations (US2 AS4)**
   - Register `contests/presets/wac-2015.json` as open and enter it. The entry stays incomplete
     until a power category is chosen.
   - Run `markFirstUpload` from the integration test, or the e2e helper. The category then shows as
     locked.
   - Run `npm run entrants -- entries set-declaration wac-2015 <CALL> power=50W --reason test`. The
     change succeeds and the history is recorded.
5. **Recovery (US4)**
   - Run `npm run entrants -- recovery issue G4OED --reason "lost key"` and redeem the code at
     `/recover`.
   - The old key now fails, and the code can't be used a second time.
6. **Aliases (US5)**
   - Request M7ABC on the account page.
   - Run `npm run entrants -- aliases pending`, then `aliases approve <id> --reason upgrade`.
   - Registering M7ABC is now refused, and `entrants show <CALL>` lists the alias.
7. **Organiser (US6)**
   - Run `entrants list --contest wae-2027 --json`, `entrants suspend`, `entries set-group … SWINDON`
     and `registration mode`.
   - Each one writes an audit entry, and the group change also writes a changelog entry.
8. **My data and deletion (US7)**
   - Download your data from the account page. It contains no key, verifier or token.
   - Delete the account by typing the callsign. Re-registering that callsign is refused.
     `recovery issue` restores the account.
9. **Look and feel (US3)**
   - Switch between System, Light and Dark: every page stays legible.
   - Tab through every page with the keyboard only.
   - Resize to 320 px: nothing scrolls sideways.

Record the evidence in `checklists/requirements.md` under "Implementation evidence", as 003 did.
