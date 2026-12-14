# ADR-0036: Email through Resend's API

**Status:** Accepted · **Date:** 2026-12-14 · **Amends:** spec 024's email choice (research R7) and ADR-0034

## Context

Organiser email (024) and the weekly newsletter (031) were built on Cloudflare's `send_email`
binding, chosen so the site used no outside service. On the Free plan that binding delivers only to
addresses verified in the Cloudflare account. Every organiser's address, and the club's mailing list,
would have to be verified first, and verifying the list sends a confirmation email to every member
unless it is caught in moderation.

The club website already sends its contact form through Resend, with the club's domain verified
there. The owner asked for the same here.

## Decision

- **Resend by default.** When the Worker secret `RESEND_API_KEY` is set, every email goes through
  one `POST https://api.resend.com/emails` (one subrequest), from `ORGANISER_EMAIL_FROM`, to any
  address. No package is added: it is a `fetch`.
- **Cloudflare's binding stays an option.** With the repository variable `WA_EMAIL_SERVICE` set to
  `cloudflare`, the deploy adds the `send_email` binding as before. Without it, the deploy no longer
  adds the binding. If both are present, Resend is used.
- **Nothing private in outcomes.** A refusal is recorded by Resend's error name (for example
  `validation_error`) or the HTTP status only: never the key or the address.
- **Its own key.** The site gets its own sending-only Resend key, so it can be revoked without
  touching the website's.

## Consequences

- Setting up email is a verified domain (already done for the club), one secret and one variable. A
  mailing list needs no verification.
- Resend's free plan allows 100 emails a day and 3,000 a month. The site sends a few a day.
- The site depends on one outside service for email. If Resend is down, a send fails, and it is
  reported as any failed send is (organiser notices, the newsletter's retry, the daily digest).
