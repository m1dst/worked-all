# radio-kit `branding` module (kit 0.2.0)

`import { … } from '@sdarc/radio-kit/branding'`. Pure, so it runs in Node, Workers and browsers.

```ts
export const CLUB_LOGO_TYPES: readonly ['image/png', 'image/jpeg', 'image/webp'];
export const CLUB_LOGO_MAX_BYTES: 60_000;
export type ClubLogoType = (typeof CLUB_LOGO_TYPES)[number];
export type LogoCheck = { ok: true; type: ClubLogoType; bytes: Uint8Array } | { ok: false; reason: string };

/** The type from the first bytes (PNG signature, JPEG FF D8 FF, RIFF....WEBP), or null. */
export function sniffImageType(bytes: Uint8Array): ClubLogoType | null;

/** Checks bytes for use as the logo; `reason` completes "The logo …" (SVG gets its own reason). */
export function checkLogoBytes(bytes: Uint8Array): LogoCheck;

/** `data:<type>;base64,<…>` for checked bytes. */
export function logoDataUri(type: ClubLogoType, bytes: Uint8Array): string;

/** Parses and re-checks a stored data URI (the declared type must match the bytes). */
export function parseLogoDataUri(value: unknown): LogoCheck;

/** True for an http(s) URL of at most 200 characters, with a dotted host and no user or password. */
export function isValidClubUrl(value: unknown): value is string;

/** True for a plain email address of at most 100 characters (one @, no spaces, a dot after the @), as War Machines. */
export function isValidContactEmail(value: unknown): value is string;
```

The names and rules are War Machines' own (`packages/shared/src/logo.ts`), so War Machines can
switch to the kit without changes.

- **Behaviour** matches War Machines' `packages/shared/src/logo.ts`, so one logo file works for
  both sites.
- **Messages** are plain English and name the file and the limit.
- **Tests** cover:
  - each type's signature;
  - a PNG renamed `.jpg` (accepted as PNG; the name doesn't matter);
  - an SVG and an HTML file (refused);
  - sizes of 60,000 bytes (accepted) and 60,001 (refused);
  - a data URI whose declared type differs from its bytes (null);
  - URLs with credentials, `javascript:`, more than 200 characters, or no host (false).
- **Release**:
  - `package.json` gets the export `"./branding"` and version 0.2.0;
  - CHANGELOG entry;
  - forkability and no-duplicates checks still pass;
  - tag `v0.2.0` only on the owner's go-ahead.
