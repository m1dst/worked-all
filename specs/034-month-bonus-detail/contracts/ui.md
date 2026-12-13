# UI contract: period detail

## The table (Leaderboard and Results tabs, a period board of a points contest)

| Column | Header (visible / accessible) | Cell |
|---|---|---|
| Place, Callsign, Score | as today | as today |
| Contacts | "Contacts" | `347` |
| one per bonus size, smallest first | "×2" / "Double bonuses"; "×3" / "Triple bonuses"; "×N" / "×N bonuses" | `12`, `0` (never blank) |
| Best contact | "Best contact" | `AT3WWA · 99 pts · ×3 Friday at five`, or `AT3WWA · 33 pts` when no bonus |

- The bonus columns are absent for `bonuses.kind` none or secret.
- The worked callsign is plain text: no link, flag or avatar.
- Numbers use `toLocaleString('en-GB')` and are right-aligned (`num`).
- At 320 px the table scrolls inside its existing scroll box, and the callsign column stays first.

## The introduction (above the table, under the period's heading)

- listed: "January's bonuses: ×3 Friday at five (on Fridays, 17:00–17:59 UTC) · ×2 Nine o’clock (at
  09:00 UTC)."
- none: "There were no bonuses in January." For a running contest: "There are no bonuses in
  January."
- secret: "January's bonuses are secret until {date, en-GB, UTC}. Scores already include them."

## Accessibility

- Headers are `<th scope="col">` with the words as the accessible name (the visible "×2" sits in
  `aria-hidden` text, and the words in a visually hidden span).
- Colours come only from theme.css tokens. No new colour pairs are expected. Any that appear are
  added to contrast.test.ts.
