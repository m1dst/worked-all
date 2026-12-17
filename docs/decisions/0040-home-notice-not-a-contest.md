# ADR-0040: A contest run elsewhere is a home notice, not a contest

**Status:** Accepted · **Date:** 2026-12-17 · **Spec:** 037 · **Research:** 037 R1–R8

## Context

The club's 2027 contest is War Machines, which runs on its own site. Once Scrabble 2026 finished,
the Contests list on the Worked All home page was empty, and nothing told members where the
club's contest was. On 2026-12-17 the owner asked for "a fake contest (or whatever best fits)"
pointing to War Machines.

A contest on Worked All brings an Enter button, entry and upload flows, leaderboards and an
entrant count. It also feeds the Hall of Fame, the history archive, the weekly newsletter and
Year on the Air. Principle III requires every contest to be a real rules document.

## Decision

- **A setting, not a contest row.** One installation setting, `home.notice`, holds a title, one
  line of text, an http(s) address, optional link wording and an optional last day. Organisers set,
  show and clear it with `settings notice …`, and each write is audited with a reason.
- **Served in `GET /config`.** That response already reads the settings on every request and is
  never cached, so a change shows on the next page load at no extra cost. `/home` is cached by
  contest and board versions, which a settings change does not move.
- **The Worker decides the last day.** `/config` sends `null` after the end of the last day in UTC,
  and doesn't send the day itself.
- **Home only.** The card comes first in the Contests list, labelled "On another site", with one
  link out and nothing to enter. No other page reads it.

The owner chose this over a fake contest and over a banner on every page.

## Consequences

- No migration. If the code is reverted, the stored row is ignored.
- There is one notice at a time. Setting it again replaces the whole notice.
- The next contest held elsewhere needs only the command, with no code or contest data.
- Club-specific values stay installation data (Principle II). War Machines appears only in the
  setting on the live site and in this decision's history; docs and tests use example addresses.

## Alternatives considered

- **A placeholder contest**: people could enter it, and every page built on contests would need to
  learn to hide it.
- **A `notices` table**: a migration, for several notices that nothing needs.
- **A field in `/home`**: its cache would need a new version input, or the notice would lag behind.
- **A banner on every page**: offered to the owner, who chose the home card.
