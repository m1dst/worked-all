# Feature Specification: Visit counting and a privacy page

**Feature Branch**: `041-web-analytics-privacy` · **Created**: 2026-12-28 · **Status**: Released 2026-12-28 (#62)

**Input**: "turn on Cloudflare Web Analytics and publish a privacy page" (owner, 2026-12-28)

**Decision**: [ADR-0044](../../docs/decisions/0044-cloudflare-web-analytics.md)

## Requirements

- **FR-001**: An organiser MUST be able to set and clear a Cloudflare Web Analytics site token from
  the command line, with a reason, audited. An invalid token MUST be refused and nothing stored.
- **FR-002**: Without a token, pages MUST NOT load the analytics script. With one, they MUST load it
  once per page load.
- **FR-003**: `/privacy` MUST say what the site keeps, who sees it, what is stored on the device,
  which other services are involved, what deleting an account removes and what stays.
- **FR-004**: `/privacy` MUST say whether visits are counted, from the same setting that loads the
  script, and that some recorded page addresses contain callsigns.
- **FR-005**: Every page's footer MUST link to `/privacy`, and it MUST meet the site's accessibility
  rules.

## Release steps

- [X] Merge the pull request (this deploys, and accepts constitution 1.3.0)
- [X] Add the site in the Cloudflare dashboard and copy its token (docs/OPERATIONS.md)
- [X] Set the token on the live site; Cloudflare accepts the reports (204)
- [ ] Check a visit appears in the dashboard
