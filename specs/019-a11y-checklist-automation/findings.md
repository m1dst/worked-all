# Findings: the checklist sweep (019)

Every problem the new checks found, and what was done. "Site" findings were fixed in the site, with
the check as their test. "Check" findings were mistakes in a check, fixed in the check (spec FR-016;
research R10). Nothing changed what people see or do beyond accessibility, so nothing went to the
owner.

## In the site

| # | View | Element | Rule | Fix |
|---|---|---|---|---|
| S1 | Contest leaderboards (the Leaderboards tab) | the board cards' headings | heading order (WCAG 1.3.1): h3 directly under the page's h1 | The cards are h2s on that tab (styled as h3, so nothing looks different); on the overview, under its "Leaderboards" h2, they stay h3s. `apps/web/src/pages/Contest.tsx` |
| S2 | Rules playground, at 320 px | the "Start from" list in the Draft section | reflow (WCAG 1.4.10): the page was 353 px wide | The playground's single column, and the grid inside each of its fields, may shrink to the window, and its selects are at most the column's width (a long option's text had held the field at 353 px). `apps/web/src/styles.css` |

## In the checks (no site change)

| # | Check | What looked wrong | Fix |
|---|---|---|---|
| C1 | Tab walk | content loaded after the heading (the account's links, an entry's buttons) wasn't in the list of tab stops | each view waits for the network to settle before the walk |
| C2 | Tab walk | Tab moving between a time field's hour and minute looked like the walk coming round | up to four Tabs inside one control are normal |
| C3 | Tab walk | the playground's rules editor keeps Tab (it inserts two spaces); Escape then Tab leaves it, as its hint says | a control that keeps Tab passes when Escape then Tab leaves it and its description says so (WCAG 2.1.2); otherwise it fails |
| C4 | Tab walk | a link wrapping onto a second line, and the next stop in a card grid, looked like going backwards | positions use where an element starts (its first line), and moving up into the next column to the right is reading order |
| C5 | Tables | the Leaderboards tab has cards, not a table | a table is required only on a leaderboard, the results and a results revision |
| C6 | Resize 200% | the Bingo cards' contest link (its name loads after the heading) was measured before it arrived | as C1 |
| C7 | Text spacing, resize | they reported 0 elements examined (only boxes that clip were counted) | they count every element with text |
| C8 | Forms | "Enter a contest" for someone already entered has only "Withdraw", which isn't a primary button | the first action button on the page is used, with a 15 s limit |
| C9 | Dialog | focus was read the moment the dialog closed, before the router moved it to the new page's heading | the check waits up to 3 s for focus to arrive in the main content. A router change in radio-kit was tried and reverted: without it, the test passes, so it wasn't needed |

## Open

None.
