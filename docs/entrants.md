# Entrants: a guide for organisers

> Every command here also runs as `npm run admin -- …`. The season's calendar and what to do when
> something goes wrong are in [the runbook](OPERATIONS.md).

How people sign in to your Worked All site, enter contests, and what you can do for them
(feature 004). Every command below records who did it, when, and why: `--reason` is always
required. Add `--env remote` to work on your club's live site (you'll be asked to confirm), and
`--as <your name>` to put your name in the audit trail.

## Signing in, without passwords or emails

An entrant claims their callsign once and receives an **access key** (`WA-XXXX-…`), shown once.
They sign in with their callsign and key on any device, and stay signed in for 30 days. The site
stores only a one-way fingerprint of the key, so nobody, including you, can read it back.

- A callsign with a suffix or prefix (`G4OED/P`, `EA8/G4OED`) is stored as its base callsign.
- `MOIEP` (a letter O for a zero) is refused, with a hint.
- Short-wave listener numbers (`SWL1066`) can't be registered: Worked All is for licensed
  amateurs (decision D12).
- A callsign is never reopened: deleting or suspending an account keeps it reserved.

## Who may register

```text
npm run entrants -- registration show
npm run entrants -- registration mode lists --reason "Members and invited clubs"
npm run entrants -- allowlist add G4VIP M0ABC --note "guest operators" --reason "Guests for the season"
npm run entrants -- settings club-name "Anytown ARC" --reason "New installation"
```

| Mode | Who can register |
|---|---|
| `lists` (default) | Callsigns on the members list or an invited club's list, or on the allowlist |
| `open` | Any valid callsign |
| `allowlist` | Only the allowlist |
| `closed` | Nobody |

If you configure Cloudflare Turnstile (feature 009 sets it up), registration and recovery also
ask for the human check.

## Lost keys: recovery codes

Check it's really them, by the club's usual means, then:

```text
npm run entrants -- recovery issue G4OED --reason "Lost key; confirmed at club night"
```

The code is printed once and works once, for 72 hours. Issuing it cancels any earlier code and
signs the entrant out everywhere. They enter it at **Recover your key** on the site and get a new
key; their entries and scores don't change. The same command restores an account the entrant
deleted.

## Other callsigns (aliases)

Entrants ask on their account page to link another callsign they alone operate (an old callsign
after an upgrade, a special-event call). You decide:

```text
npm run entrants -- aliases pending
npm run entrants -- aliases approve 12 --reason "Upgraded from M7ABC"
npm run entrants -- aliases reject 13 --reason "Club call: use operator credit instead"
npm run entrants -- aliases add M0ABC M7ABC --reason "Upgrade, told me in person"
npm run entrants -- aliases revoke M7ABC --reason "Approved by mistake"
```

An approved alias belongs to one entrant only, and nobody else can register it. Contacts logged
under it count for that entrant. Club calls operated by many people use operator credit instead
(feature 005).

## Entries

Entrants enter from the contest's page, or automatically when they first upload a log for it.
Whether they may enter is decided when they enter, by the contest's rules ("You can enter if your
callsign is on the members or invited list."). Their club comes from the invited-club lists at
that moment and then stays fixed. Choices such as a power category lock as the contest says
(usually at their first upload).

```text
npm run entrants -- entrants list --contest wae-2027 --group ANDOVER
npm run entrants -- entries set-group wae-2027 M0ANA SWINDON --reason "Moved clubs in March"
npm run entrants -- entries set-declaration counties G4OED power=100W --reason "Declared wrongly"
npm run entrants -- entries withdraw wae-2027 G9XYZ --reason "Entered by mistake" --private
npm run entrants -- entries restore wae-2027 G9XYZ --reason "My error"
npm run entrants -- entries add wae-2027 G4OED --reason "Paper log arrived late"
```

Changing a club or withdrawing someone shows in the contest's public changelog ("An entrant's club
was corrected"); add `--private` to leave your reason out of it. Changes that can move scores ask
for the affected results to be recalculated (feature 005).

## Suspending, and deleting accounts

```text
npm run entrants -- entrants suspend G9XYZ --reason "Abusive uploads"
npm run entrants -- entrants restore G9XYZ --reason "Sorted out"
npm run entrants -- entrants delete G9XYZ --confirm G9XYZ --reason "Asked by email to delete"
```

Suspension signs the entrant out everywhere and stops them signing in, recovering or uploading;
their standings don't change unless you also withdraw their entries. Entrants can delete their own
account from the account page. Deletion withdraws them from contests that aren't final and removes
their keys and sessions; published final results keep their place, and the callsign stays
reserved.

## What the site keeps about an entrant

Their callsign, any linked callsigns, their entries and choices, and when they signed in. Never a
name, an email, a phone number or an address. Client addresses are kept only as short salted
fingerprints, for rate limits, and cleared within a day or two. Entrants can download everything
from their account page.
