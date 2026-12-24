/**
 * 040 (research R4): a contact's fingerprint as the server makes it (`scoring/checks.ts`). A record
 * with no station callsign or operator takes its station part from the callsign the account
 * registered with, so it is the same before and after a primary switch; every other record uses the
 * station resolved from the record. Without `fingerprintCallsign` this is the kit's fingerprint.
 */
import { qsoFingerprint, type NormalizedQso, type StationResolution } from '@sdarc/radio-kit/ham';

export function fingerprintOf(qso: NormalizedQso, st: Extract<StationResolution, { ok: true }>, fingerprintCallsign?: string): string {
  return qsoFingerprint(qso, st.source === 'assumed' && fingerprintCallsign ? fingerprintCallsign : st.stationBase);
}
