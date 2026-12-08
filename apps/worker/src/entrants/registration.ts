/**
 * Who may register (004 FR-006, research R4). Modes: `open` (any valid callsign), `lists` (an open
 * period on `members` or `invited`, or on the allowlist; the default), `allowlist`, `closed`.
 */
import { HttpError } from '@sdarc/radio-kit/http';
import { validateCallsign } from '@worked-all/refdata';
import { codes } from '../http/errors.js';
import { loadSettings } from '../settings.js';

const LISTENER_ID = /^[A-Z]{2,8}\d{1,6}$/;

/** The Worked All callsign rule: 003's validation (base callsign, designators removed), with hints. */
export function validateEntrantCallsign(input: string): { ok: true; callsign: string } | { ok: false; message: string; details?: Record<string, unknown> } {
  const v = validateCallsign(input);
  if (v) return { ok: true, callsign: v.base };
  const upper = input.trim().toUpperCase();
  if (LISTENER_ID.test(upper))
    return {
      ok: false,
      message: `${upper} isn't a callsign. Worked All is for licensed radio amateurs, so short-wave listener numbers can't be registered.`,
      details: { notACallsign: true },
    };
  if (upper.includes('O') && validateCallsign(upper.replaceAll('O', '0')))
    return {
      ok: false,
      message: `"${upper}" isn't a valid callsign. Check for the letter O where a zero (0) belongs, e.g. ${validateCallsign(upper.replaceAll('O', '0'))!.base}.`,
      details: { hint: 'letter-o-for-zero' },
    };
  return { ok: false, message: 'Enter a valid callsign, for example G4ABC (a /P or /M suffix is removed).' };
}

/** True when `callsign` has an open period on `members` or `invited`, or is on the allowlist. */
export async function onListsOrAllowlist(db: D1Database, callsign: string): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM list_periods WHERE list IN ('members', 'invited') AND value = ?1 AND valid_to IS NULL
       UNION ALL SELECT 1 FROM registration_allowlist WHERE callsign = ?1 LIMIT 1`,
    )
    .bind(callsign)
    .first();
  return !!row;
}

export async function onAllowlist(db: D1Database, callsign: string): Promise<boolean> {
  return !!(await db.prepare('SELECT 1 AS ok FROM registration_allowlist WHERE callsign = ?1').bind(callsign).first());
}

/** Throws the reason registration is refused, or resolves when the callsign may register. */
export async function mayRegister(db: D1Database, callsign: string): Promise<void> {
  const s = await loadSettings(db);
  if (s.registrationMode === 'open') return;
  if (s.registrationMode === 'closed') throw codes.fail('REGISTRATION_CLOSED', 'Registration is closed. Please contact the organiser.');
  if (s.registrationMode === 'allowlist') {
    if (!(await onAllowlist(db, callsign)))
      throw codes.fail('NOT_ALLOWLISTED', 'This callsign is not on the list of callsigns that may register. Please ask the organiser.');
    return;
  }
  if (!(await onListsOrAllowlist(db, callsign)))
    throw codes.fail('NOT_ON_LIST', `Registration is open to members of ${s.clubName} and invited clubs. Ask the organiser if you should be on the list.`);
}

export { HttpError };
