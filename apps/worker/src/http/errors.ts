/** Worked All's API error codes, merged with the kit's (004 contracts/http-api.md). */
import { defineErrorCodes } from '@sdarc/radio-kit/http';

export const codes = defineErrorCodes({
  NOT_ON_LIST: 403,
  ENTRY_NOT_ELIGIBLE: 403,
  ENTRY_CLOSED: 409,
  /** 007: the contest is in judging; entries and contacts no longer change. */
  RESULTS_PENDING: 409,
  /** 007: a contest's results aren't published yet. */
  RESULTS_NOT_PUBLISHED: 404,
  DECLARATION_UNKNOWN_OPTION: 400,
  DECLARATION_LOCKED: 409,
  ALIAS_UNAVAILABLE: 409,
  ALIAS_LIMIT: 409,
  // 005
  IMPORT_NOT_COMPLETE: 409,
  JOB_RUNNING: 409,
  // 024: an organiser action the service refuses (details.reason names why, e.g. last_organiser)
  ORGANISER_REFUSED: 409,
  // 027: an avatar photo already approved, rejected, withdrawn or replaced
  AVATAR_DECIDED: 409,
  // 031: the weekly newsletter (contracts/http.md)
  WRONG_STATE: 409,
  ALREADY_SENT: 409,
  EMAIL_UNAVAILABLE: 409,
  NO_EMAIL: 409,
  // 032: QRZ logbook links (contracts/http.md)
  QRZ_LINK_LIMIT: 409,
  QRZ_KEY_LINKED: 409,
  QRZ_REFUSED: 422,
  QRZ_UNAVAILABLE: 502,
  QRZ_UNREADABLE: 502,
  QRZ_SITE_KEYS_OFF: 409,
  // 035: an organiser switched contact downloads off (contracts/http.md)
  DOWNLOADS_OFF: 403,
  // 040: switching the primary callsign (contracts/api.md)
  NOT_AN_APPROVED_ALIAS: 409,
  PRIMARY_CHANGED: 409,
  SWITCH_TOO_SOON: 429,
});
