# Contract: the checklist checks

Each check runs on every view in `tests/acceptance/views.ts` unless noted, and returns
`{ examined: number; failures: string[] }`. A failure names the project, theme, view, path,
element (a short selector or the first 80 characters of its HTML) and rule.

| Check | Manual step / WCAG | Themes | Widths | Self-check (planted failure) |
|---|---|---|---|---|
| `skipLink` | 1 · 2.4.1 | one | desktop, phone | skip link's target removed |
| `tabWalk` (focus visible, order, no trap) | 2 · 2.4.3, 2.4.7, 2.1.2 | light, dark | desktop, phone | `outline: none; box-shadow: none` on focus |
| `notObscured` (within the Tab walk) | 2 · 2.4.11 | light, dark | desktop, phone | a fixed box over a focused field |
| `structure` (one h1, heading order, landmarks) | 3 · 1.3.1, 2.4.6 | one | desktop | a second `h1`; the footer removed |
| `names` (fields, buttons, links, selects) | 4 · 4.1.2, 3.3.2 | one | desktop | a field's label removed |
| `formErrors` (6 forms) | 4 · 3.3.1, 4.1.3 | one | desktop, phone | the error's live region stripped |
| `dialogTrap` (access-key dialog) | 4 · 2.1.2, 2.4.3 | one | desktop, phone | (proven by the walk's no-trap self-check inverted: focus leaves a planted modal) |
| `tables` (caption or name; headers) | 5 · 1.3.1 | one | desktop | a caption and `th` removed |
| `liveRegions` (upload progress, preview ready) | 6 · 4.1.3 | one | desktop, phone | the status region removed before upload |
| `certificateName` | 7 · 1.1.1, 4.1.2 | one | desktop | the certificate's name removed |
| (one-page A4 print) | 7 | — | desktop | AC7's `certificates.spec.ts`, also run as AC8 evidence |
| `reflow` | 1.4.10 | one | 320 px | a 500 px `div` outside a table |
| `textSpacing` | 1.4.12 | one | desktop, phone | text in a fixed-height `overflow: hidden` box |
| `resize200` | 1.4.4 | one | desktop at 200% (640 CSS px) | as `textSpacing`, at 200% |

**Totals reported** by the spec at the end of each project: views checked, elements examined per
check, failures (expected 0).

**Audit:** `scripts/acceptance/criteria.ts` AC8 `checks` gains
`{ kind: 'playwright', specs: ['tests/acceptance/a11y-checklist.spec.ts'] }` (both projects) and
`{ kind: 'playwright', specs: ['tests/acceptance/certificates.spec.ts'], project: 'desktop-chromium' }`.
