# Quickstart: validating the Scheme Library (012)

Nothing here touches a real Cloudflare account.

## Automated gates

| Command | Proves |
|---|---|
| `npm test` | **engine:** the `suffixLetter` table (SC-005); every preset, new and old, against its hand-computed results and rules text in Node, workerd and jsdom (SC-001, SC-002).<br>**playground:** every new preset listed, and its golden results equal through the playground core.<br>**commands:** `contest new --from` each new preset validates (SC-004) |
| `npm run bench` | an upload batch against `kilometre-2028` within WAE 2027's batch budget (SC-006) |

## Scenarios

1. **Playground:** open `/playground`, choose "Worked All Zones 2028", add its sample logs; the
   standings show within a minute (SC-003).
2. **Next year:** run `npm run admin -- contest new --from alphabet-2028 --id alphabet-2029`, then
   `contest check` on the file: no warnings.
3. **Guide:** `docs/scheme-library.md` has all nine entries, each with its log fields (SC-007), and
   every §6 row in WORKED_ALL_SPEC points to a preset.

Record the evidence in `checklists/requirements.md`.
