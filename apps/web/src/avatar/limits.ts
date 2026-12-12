/**
 * 027: the server's avatar limits (apps/worker/src/avatars/limits.ts; a test keeps them equal), and
 * the largest file the editor will open.
 */
export const LARGE = { size: 256, maxBytes: 48_000 } as const;
export const SMALL = { size: 64, maxBytes: 8_000 } as const;
export const MAX_BODY = 80_000;
export const SAVES_PER_DAY = 10;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
