/** 040 US3 (research R4): the browser's fingerprints equal the server's for a switched account. */
import { normalizeQso, qsoFingerprint, resolveStation, type QsoInput } from '@sdarc/radio-kit/ham';
import { describe, expect, it } from 'vitest';
import { fingerprintOf } from './fingerprint.js';

// After a switch: the primary is M9WHQ, 2E0WHQ (the registered callsign) an approved alias.
const me = { callsign: 'M9WHQ', aliases: ['2E0WHQ'] };

function resolved(rec: QsoInput) {
  const n = normalizeQso(rec);
  if (!n.ok) throw new Error(n.reason);
  const st = resolveStation(n.qso, me);
  if (!st.ok) throw new Error(st.reason);
  return { qso: n.qso, st };
}

describe('fingerprintOf', () => {
  it('uses the registered callsign for a record with no station callsign, as the server does', () => {
    const { qso, st } = resolved({ call: 'DL1ABC', date: '20270310', time: '1200', band: '20m', mode: 'CW' });
    expect(st.source).toBe('assumed');
    // The server stored it under the registered callsign (fingerprint-switch.test.ts).
    expect(fingerprintOf(qso, st, '2E0WHQ')).toBe(qsoFingerprint(qso, '2E0WHQ'));
    expect(fingerprintOf(qso, st, '2E0WHQ').startsWith('2E0WHQ|')).toBe(true);
  });

  it('uses the record’s own station otherwise, and is the kit’s fingerprint without a registered callsign', () => {
    const { qso, st } = resolved({ call: 'DL1ABC', date: '20270310', time: '1200', band: '20m', mode: 'CW', station: 'M9WHQ/P' });
    expect(fingerprintOf(qso, st, '2E0WHQ')).toBe(qsoFingerprint(qso, 'M9WHQ'));
    const plain = resolved({ call: 'DL1ABC', date: '20270310', time: '1200', band: '20m', mode: 'CW' });
    expect(fingerprintOf(plain.qso, plain.st)).toBe(qsoFingerprint(plain.qso, plain.st.stationBase));
  });
});
