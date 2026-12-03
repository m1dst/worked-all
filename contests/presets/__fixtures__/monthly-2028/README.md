# monthly-2028 fixture

Synthetic logs for `contests/presets/monthly-2028.json` (011 T017). `expected.json` is worked out
by hand from the table below, never generated from engine output (constitution VIII). Countries,
continents and CQ zones come from the synthetic `_shared/cty-test.dat`.

Reference data: `lists/members.json` (G0TST, M0KYB, G4AND, M1DST) is the entry list and March's
"club member" list. June uses the shipped `uk-ei-squares` list and November the shipped
`uk-counties-2015` list, with counties given in the logs as `APP_WA_COUNTY`. Every contact is at
10:00 UTC, and the epochs in `expected.json` are those dates at 10:00.

## G0TST: one or two things each month

| Month | Contacts (date) | Counts | Doesn't count | Score | Reached |
|---|---|---|---|---|---|
| Jan: continents | DL1AAA (5th), PY2AAA (6th), F5AAA (7th) | EU, SA | F5AAA: EU again | 2 | 6 Jan |
| Feb: grid4 on 6m | G4AAA IO91 (3rd), F5BBB JN18 (4th), DL1BBB JO31 on 20m (5th) | IO91, JN18 | DL1BBB: not 6m | 2 | 4 Feb |
| Mar: members (baseCall) | M1DST (2nd), M1DST/P (3rd), M0KYB (4th) | M1DST, M0KYB | M1DST/P: same base call | 2 | 4 Mar |
| Apr: CQ zones | JA1AAA (2nd), K1AAA (3rd) | 25, 5 | | 2 | 3 Apr |
| May: prefix initials on 2m | G4BBB (2nd), ON4AAA on 70cm (3rd) | G | ON4AAA: not 2m | 1 | 2 May |
| Jun: UK/EI squares | G4CCC IO91 (2nd), DL1CCC JO31 (3rd) | IO91 | JO31: not on the list | 1 | 2 Jun |
| Jul: countries on 6m | EA3AAA (2nd), I1AAA (3rd) | EA, I | | 2 | 3 Jul |
| Aug: satellite | PY2BBB via SAT (2nd), F5CCC (3rd) | PY | F5CCC: not satellite | 1 | 2 Aug |
| Sep: WPX prefixes | PA3AAA (2nd), PA3BBB (3rd), OK1AAA (4th) | PA3, OK1 | PA3BBB: PA3 again | 2 | 4 Sep |
| Oct: countries on 160m | EI2AAA (2nd) | EI | | 1 | 2 Oct |
| Nov: UK counties | G4DDD Wiltshire (2nd), G4EEE "Narnia" (3rd), G4FFF no county (4th) | WILTSHIRE | Narnia: not a county on the list; G4FFF: none given | 1 | 2 Nov |
| Dec: prefix initials on 10m | VE3AAA (2nd), W1AAA (3rd) | V, W | | 2 | 3 Dec |

The year: 2+2+2+2+1+1+2+1+2+1+1+2 = **19**, from 19 credits. There are 18 different entity
strings, because IO91 counts in both February and June: each month is scored on its own, so it
scores twice, but it's one entity. Reached on 3 December, the latest month's reached time.

## M0KYB: three months

| Month | Contact | Counts | Score | Reached |
|---|---|---|---|---|
| Jan | JA1BBB (10th) | AS | 1 | 10 Jan |
| Mar | G0TST (10th) | G0TST (a member) | 1 | 10 Mar |
| Jul | DL1DDD on 6m (10th) | DL | 1 | 10 Jul |

Year: **3**, reached 10 July.

## G4AND: January only

DL2AAA (3rd), PY3AAA (4th), K3AAA (8th): EU, SA and NA. January **3**, reached 8 January; year **3**.

## Standings and awards

- **Year:** G0TST 19 is first. G4AND and M0KYB both have 3; G4AND reached it first (8 January,
  against 10 July), so G4AND is second and M0KYB third.
- **January:** G4AND 3, G0TST 2, M0KYB 1.
- **March and July:** G0TST 2, M0KYB 1, G4AND 0.
- **Every other month:** G0TST first. G4AND and M0KYB share second on 0 (ties at 0 have no
  reached time, so they share the place; the list is ordered by entrant id).
- **Awards:** the champion's top 3 go to G0TST, G4AND and M0KYB. G4AND wins January and G0TST the
  other eleven months; everyone is above the minimum of 1.
