/** Worked All's API error codes, merged with the kit's (004 contracts/http-api.md). */
import { defineErrorCodes } from '@sdarc/radio-kit/http';

export const codes = defineErrorCodes({
  NOT_ON_LIST: 403,
  ENTRY_NOT_ELIGIBLE: 403,
  ENTRY_CLOSED: 409,
  DECLARATION_UNKNOWN_OPTION: 400,
  DECLARATION_LOCKED: 409,
  ALIAS_UNAVAILABLE: 409,
  ALIAS_LIMIT: 409,
  // 005
  IMPORT_NOT_COMPLETE: 409,
  JOB_RUNNING: 409,
});
