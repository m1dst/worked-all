# ADR-0044: Visits are counted with Cloudflare Web Analytics, off by default

**Status:** Proposed; accepted when its pull request is merged · **Date:** 2026-12-28 · **Spec:** 041

## Context

On 2026-12-28 the owner asked for Cloudflare Web Analytics and a privacy page. Constitution IX,
ADR-0012 and 004 FR-040 ruled out any analytics service. Cloudflare already hosts the site and
handles every request, so it is not a new company receiving visitors' data.

## Decision

- **Principle IX gains one exception** (constitution 1.3.0): Cloudflare Web Analytics, off unless
  the installation sets its site token, and described on the privacy page. This supersedes
  ADR-0012's "no analytics" for that service only.
- **The token is an installation setting**, `analytics.token`, set with `settings analytics`, audited,
  and served in `GET /config`. It is public. No token means no script.
- **The page loads the script itself**, as it does Turnstile's. Cloudflare's automatic setup is not
  used: on the Free plan it has no rules, so it covers every site under the domain.
- **The CSP** allows the script from `static.cloudflareinsights.com` and reports to
  `cloudflareinsights.com`.
- **`/privacy`** describes what the code does and reads the same setting, so it can't disagree with
  whether visits are counted.

## Consequences

- Cloudflare records page paths, and some contain callsigns (entrant pages, the organiser's account
  pages). It does not log query strings. The privacy page says so.
- Cloudflare does not version its script, so it can't be pinned with an integrity hash. It runs with
  the page's access, as Turnstile's does.
- A feature that stores or sends something new must update the privacy page.
- To turn it off, clear the setting; no deployment is needed.
