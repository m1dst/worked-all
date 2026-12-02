/** Reference-data errors carry stable codes (contracts/refdata-api.md); messages are en-GB. */
export type RefdataErrorCode =
  | 'REFDATA_VERSION_MISSING'
  | 'REFDATA_LIST_NOT_FOUND'
  | 'REFDATA_FROZEN'
  | 'REFDATA_INVALID'
  | 'REFDATA_INVALID_CALLSIGN'
  | 'REFDATA_COLUMN_MISSING'
  | 'REFDATA_NOT_FOUND';

export class RefdataError extends Error {
  constructor(
    readonly code: RefdataErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'RefdataError';
  }
}
