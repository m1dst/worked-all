/**
 * 027 (research R2, R5, R9): the two renditions an avatar photo is saved as, and the limits on
 * saving one. The web app keeps its own copy (apps/web/src/avatar/limits.ts); a test keeps them equal.
 */
export const LARGE = { size: 256, maxBytes: 48_000 } as const;
export const SMALL = { size: 64, maxBytes: 8_000 } as const;
/** The JSON body of `PUT /me/avatar`: both renditions as base64 data URIs, with room to spare. */
export const MAX_BODY = 80_000;
export const SAVES_PER_DAY = 10;
