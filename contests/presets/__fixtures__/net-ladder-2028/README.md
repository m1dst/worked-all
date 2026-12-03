# net-ladder-2028 fixture

Synthetic logs for `contests/presets/net-ladder-2028.json` (012 T011); `expected.json` is worked
out by hand. A contact counts when the worked station is on the members list (G0TST, M0KYB, G4AND,
M1DST, G4OED) and it is made on the net: a Tuesday, 19:00–20:59 UTC. Each member counts once a
month. 2028-01-04, 2028-01-11, 2028-02-01 and 2028-03-07 are Tuesdays.

| Entrant | Date and time (UTC) | Worked | Counts? |
|---|---|---|---|
| G0TST | Tue 4 Jan 19:30 | M1DST | yes (January) |
| G0TST | Tue 4 Jan 20:15 | G4OED | yes (January) |
| G0TST | Tue 11 Jan 19:10 | M1DST/P | no: M1DST already counted in January |
| G0TST | Wed 5 Jan 19:30 | M0KYB | no: not a Tuesday |
| G0TST | Tue 4 Jan 21:00 | M0KYB | no: after the net (hour 21) |
| G0TST | Tue 1 Feb 19:05 | M1DST | yes (February: a new month) |
| G0TST | Tue 1 Feb 19:40 | DL1AAA | no: not a member |
| M0KYB | Tue 4 Jan 19:00 | G0TST | yes (January) |
| M0KYB | Tue 7 Mar 20:59 | G4AND | yes (March) |
| G4AND | Tue 7 Mar 19:30 | G0TST | yes (March) |
| G4AND | Tue 7 Mar 19:31 | M0KYB | yes (March) |

- **The ladder:** G0TST **3** (2 different members; reached 1 Feb 19:05); M0KYB **2** (reached
  7 Mar 20:59); G4AND **2** (reached 7 Mar 19:31). G4AND reached 2 first: 2nd; M0KYB 3rd.
- **January:** G0TST 2, M0KYB 1, G4AND 0. **February:** G0TST 1; G4AND and M0KYB share 2nd on 0.
  **March:** G4AND 2, M0KYB 1, G0TST 0. **April to December:** everyone 0, sharing 1st.
- **Awards:** champion G0TST, G4AND, M0KYB; January and February G0TST, March G4AND; April to
  December not awarded (nobody reached the minimum of 1).
