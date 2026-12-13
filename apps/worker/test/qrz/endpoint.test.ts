/** 032 T016: QRZ's address, or a stand-in only for local runs (contracts/qrz-api.md). */
import { QRZ_LOGBOOK_URL } from '@sdarc/radio-kit/qrz';
import { describe, expect, it } from 'vitest';
import { qrzEndpoint } from '../../src/qrz/endpoint.js';

const STAND_IN = 'http://127.0.0.1:8799/api';

describe('qrzEndpoint', () => {
  it('uses the stand-in only for a request to this machine', () => {
    expect(qrzEndpoint({ QRZ_API_URL: STAND_IN }, 'http://localhost:8790/api/v1/me/qrz/fetch')).toBe(STAND_IN);
    expect(qrzEndpoint({ QRZ_API_URL: STAND_IN }, 'http://127.0.0.1:8790/x')).toBe(STAND_IN);
  });

  it('always calls QRZ on a live host, with no stand-in set, and from the scheduled job', () => {
    expect(qrzEndpoint({ QRZ_API_URL: STAND_IN }, 'https://workedall.example.org/api/v1/me/qrz/fetch')).toBe(QRZ_LOGBOOK_URL);
    expect(qrzEndpoint({ QRZ_API_URL: STAND_IN }, 'http://localhost.example.org/x')).toBe(QRZ_LOGBOOK_URL);
    expect(qrzEndpoint({}, 'http://localhost:8790/x')).toBe(QRZ_LOGBOOK_URL);
    expect(qrzEndpoint({ QRZ_API_URL: STAND_IN }, null)).toBe(QRZ_LOGBOOK_URL);
  });
});
