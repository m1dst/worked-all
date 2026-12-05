/** Request bodies are small JSON objects (004 contracts/http-api.md). */
export const MAX_BODY_BYTES = 16 * 1024;

/** 024 (research R4): a contest rules document in an organiser request (presets are under 9 KB). */
export const ORGANISER_RULES_BYTES = 64 * 1024;
