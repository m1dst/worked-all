# Research: Club look and feel

Sources: the War Machines review (2026-12-05) and the review of the new.sdarc.net source
(`website/astro`, 2026-12-05), both done for this feature.

## R1. Where the logo and URL checks live

- **Decision:** a new radio-kit module, `@sdarc/radio-kit/branding`, holding:
  - the allowed types (PNG, JPEG, WebP) and the 60,000-byte limit;
  - type sniffing from magic bytes;
  - data-URI encoding and parsing (refusing a declared type that disagrees with the bytes);
  - the club-URL check (http or https, at most 200 characters, no credentials).

  It is released as kit 0.2.0.
- **Rationale:** War Machines already has these in `packages/shared/src/logo.ts`. A second copy in
  Worked All would break constitution VI ("never as a diverging copy"). Its rules are generic
  platform code, not product logic.
- **Alternatives:** copy War Machines' file into Worked All (rejected: two copies); move War
  Machines onto the kit now (out of scope: War Machines adopts kit releases deliberately, per
  principle VI).

## R2. The red call to action and the constitution's "blue and white"

- **Decision:** red `#d7372a` is used only for the Register button (and its hover state
  `#b52c21`). Every other action is blue.
- **Rationale:** principle IX names a blue and white identity. The club site uses red only for
  "Join", and matching that keeps the identity while copying the club's emphasis.
- **Alternatives:** an all-blue site (loses the club resemblance the owner asked for).

## R3. Fonts

- **Decision:** `@fontsource-variable/inter` and `@fontsource-variable/roboto`, importing only the
  latin subset CSS. Vite copies the woff2 files into hashed `/assets` files (already immutable,
  CSP `font-src 'self'`) with `font-display: swap`. The licence texts go into
  `apps/web/public/licences/` and are named in the footer credit's notes.
- **Rationale:**
  - The constitution forbids a third-party font service.
  - Variable fonts cover every weight new.sdarc.net uses (Roboto 400–800, Inter 300–600) in one
    file each.
  - The licences (both SIL OFL-1.1, as shipped in the packages, checked 2026-12-05) are compatible
    with the project's licence.
- **Alternatives:** Google Fonts (forbidden; it also leaks visitors' IP addresses); copying files
  into `public/fonts` by hand (no version tracking).

## R4. Palette

- **Decision:**
  - **Light tokens:** brand `#1474c4` (links, buttons, table header); brand-dark `#0f5c9c`
    (hover); accent `#d7372a` / `#b52c21` (Register); navy `#0b2a4a` (banner gradient start, to
    `#123c66`); ink `#262626` (neutral-800); muted `#525252`; surface `#ffffff`; page
    `#fafafa`; line `#e5e5e5`; footer `#171717` with text `#d4d4d4`.
  - **Dark tokens:** page `#0b1220`, surface `#111a2b`, line `#24324a`, ink `#e8edf5`, muted
    `#a9b6c9`, brand `#6aaef0` (text on dark), buttons `#1474c4` with white text, the same footer.
  - The existing medal, status and focus tokens are kept and re-tuned.
- **Rationale:** these are new.sdarc.net's values (its `@theme` block and Tailwind neutrals), and
  contrast.test.ts proves each pair. The site has no dark theme, so this one keeps the navy and
  blue character.
- **Alternatives:** keep the current navy and royal blue (rejected by the owner: "not very nice").

## R5. Header and menu

- **Decision:**
  - The header is white and sticky (`position: sticky; top: 0`), as new.sdarc.net's main
    navigation is.
  - The brand shows the logo plate or the club name, then "Worked All".
  - Navigation uses uppercase semibold links with a 2px brand underline that grows on hover, and
    `aria-current="page"` on the current section.
  - At 900 px and below, a "Menu" button (`aria-expanded`, `aria-controls`) opens a panel below
    the header. Escape or a link closes it, and focus returns to the button.
  - The theme choice moves into the footer, so the header stays clean.
- **Rationale:** this is the club site's pattern, with War Machines' accessible menu behaviour.
  The 019 checklist already checks focus and Escape.
- **Alternatives:** new.sdarc.net's three stacked bars (too heavy for an app); an off-canvas
  drawer (needs a focus trap for little gain).

## R6. Page banner

- **Decision:** a `PageBanner` holding a small frosted pill (the club name, or "Hall of Fame"),
  the h1 and a subtitle, on a navy gradient (`linear-gradient(135deg, navy, #123c66)`). It is
  used on the contest pages (subtitle: the contest's dates and state), the Hall of Fame (the
  number of years) and archive pages ("<year> · shown as published"). Other pages keep a plain h1
  in the content.
- **Rationale:** the club's competition pages look like this, and the owner pointed at them.

## R7. Tables and winners

- **Decision:**
  - A `.table` style with a brand-blue `thead` and white small uppercase headings
    (0.78rem, .05em letter-spacing), zebra rows and right-aligned tabular numbers.
  - The table is wrapped in the existing focusable scroll region.
  - Winners get a `Winner` mark: an inline SVG cup (aria-hidden) plus visible text ("Overall
    winner" or the place in words), and medal tokens only beside words.
- **Rationale:** the "prose table" from the club site is its modern style. Its yellow and red
  league cells are a legacy look the review advised against. Principle IX: never colour alone.

## R8. QRZ.com links

- **Decision:**
  - `QrzLink` takes the shown callsign and computes `baseCallsign()` from the kit's `ham` module
    (already used by the web app). With no base callsign, it renders nothing.
  - It renders `<a href="https://www.qrz.com/db/{BASE}" target="_blank" rel="noopener
    noreferrer">`, whose accessible name is "{BASE} on QRZ.com (opens in a new tab)".
  - Archive, results and award tables: the callsign itself is the QRZ link.
  - Leaderboards: the callsign stays linked to the entrant page, followed by a small "QRZ" link.
  - Entrant page: a "View {BASE} on QRZ.com" link under the h1.
  - Hall of Fame winners: each callsign is a QRZ link.
- **Rationale:** the owner asked for it. The kit already strips designators the same way scoring
  does. Nothing is fetched from QRZ.

## R9. Logo serving and caching

- **Decision:**
  - The logo is stored as a data URI under `settings.club.logo`.
  - `loadSettings` reads every row except the blob (`CASE WHEN key='club.logo' THEN NULL`) and
    keeps its `updated_at` as `clubLogoVersion`.
  - `GET /api/v1/club/logo` re-checks the stored value with the kit and returns its bytes with
    the sniffed `Content-Type` and `nosniff`. When `?v=` matches the current version it sends
    `Cache-Control: public, max-age=31536000, immutable`, otherwise `public, max-age=300`. It
    returns 404 when no logo is set or the stored one is invalid.
  - `/config` adds `clubLogoUrl: /api/v1/club/logo?v=<version>` or null.
- **Rationale:** this is War Machines' proven design. A 60,000-byte value stays well under D1's
  limits, and no R2 or KV is needed.

## R10. Footer and version

- **Decision:**
  - The footer is dark, in up to three columns that collapse on a phone:
    - the club: the name (linked to `club.url` when set), plus the invitation line when
      `club.invite` is set;
    - the site: Help (rules and privacy), Hall of Fame, Rules playground, and the theme choice;
    - about: "Worked All is free for non-commercial use", linked when `site.sourceUrl` is
      set; "Times in UTC"; the version line.
  - `/version` adds `builtAt`, parsed from the existing `BUILD_ID` (`<sha>-<YYYYMMDDHHmm>`), or
    null when it doesn't match.
  - The build links to `<sourceUrl>/commit/<sha>` only when `sourceUrl` is set.
- **Rationale:** War Machines' footer, made configurable: SDARC's repository is private, so its
  source links are off by default.
- **Invitation contact:** stored as `club.invite`. It is either an email address (shown as a
  `mailto:` link) or an http(s) URL checked with the kit's URL check, at most 200 characters.

## R11. Tests and baselines

- **Decision:**
  - Unit tests: the kit branding checks, `QrzLink` (designators, invalid values, rel and name),
    `PageBanner`, the footer (with and without each setting, and a failed version fetch), the
    mobile menu (aria-expanded, Escape, focus return), the logo route (types, versioned caching,
    404, invalid stored value), `/config` and the commands (including refusals and the audit).
  - The contrast test lists every new pair.
  - The 019 checklist and e2e run at 320, 768 and 1280 px in both themes.
  - There are no screenshot baselines, so none are recaptured.
- **Rationale:** spec FR-012 and FR-033, and SC-002 and SC-003.
