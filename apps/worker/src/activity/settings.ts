/**
 * 030 research R6: how many days without an upload make a member "gone quiet" (default 30). An
 * organiser-only setting, so it lives here, not in the site-wide `Settings` the public pages read.
 */
import { setRawSettingStmt } from '../settings.js';

export const QUIET_KEY = 'activity.quietDays';
export const QUIET_DEFAULT = 30;
export const QUIET_MIN = 7;
export const QUIET_MAX = 365;

/** A valid number of days, or null. */
export function parseQuietDays(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= QUIET_MIN && value <= QUIET_MAX ? value : null;
}

/** The stored value, or the default when unset or invalid. */
export function quietDaysOf(valueJson: string | null | undefined): number {
  if (!valueJson) return QUIET_DEFAULT;
  try {
    return parseQuietDays(JSON.parse(valueJson)) ?? QUIET_DEFAULT;
  } catch {
    return QUIET_DEFAULT;
  }
}

/** One statement for a read batch: the stored `value_json`, or no row. */
export const quietDaysStmt = (db: D1Database) => db.prepare('SELECT value_json FROM settings WHERE key = ?1').bind(QUIET_KEY);

export async function loadQuietDays(db: D1Database): Promise<number> {
  return quietDaysOf((await quietDaysStmt(db).first<{ value_json: string }>())?.value_json);
}

/** The setting and its audit row (`settings.activity_quiet_days`), for one batch. */
export function setQuietDaysStmts(db: D1Database, days: number, input: { actor: string; reason: string; now: number }): D1PreparedStatement[] {
  return [
    setRawSettingStmt(db, QUIET_KEY, days, input.now),
    db
      .prepare('INSERT INTO audit_log (at, actor, action, target, reason) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(input.now, input.actor, 'settings.activity_quiet_days', String(days), input.reason),
  ];
}
