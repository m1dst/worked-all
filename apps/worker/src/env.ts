/** The Worker's bindings and configuration (contracts/scheduled-jobs.md "Configuration"). */
export interface WorkerEnv {
  DB: D1Database;
  /** Secret: published CSV of the club's membership sheet. */
  MEMBERS_CSV_URL?: string;
  /** Callsign column name in that sheet (default `Callsign`). */
  MEMBERS_CSV_COLUMN?: string;
  /** Secret: JSON `{ "<GROUP>": "<csv url>" }` for invited clubs that publish a sheet. */
  INVITED_CSV_URLS?: string;
  /** Default https://www.country-files.com/cty/cty.dat. */
  COUNTRY_FILE_URL?: string;
}
