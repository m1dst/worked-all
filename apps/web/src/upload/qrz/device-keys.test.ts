/** 032 T024: QRZ keys kept on this device (data-model.md "Browser storage"; FR-003, US1-6). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adoptDeviceKeys, deviceKeyName, forgetDeviceKey, forgetQrzKeys, readDeviceKey, saveDeviceKey, savePosition } from './device-keys.js';

describe('device QRZ keys', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('keeps the key and position under wa.qrz.<player>.<link>', () => {
    expect(saveDeviceKey(3, 7, { key: 'ABCD-1234', lastLogid: 0, lastPullAt: null })).toEqual({ remembered: true });
    expect(deviceKeyName(3, 7)).toBe('wa.qrz.3.7');
    expect(JSON.parse(localStorage.getItem('wa.qrz.3.7')!)).toEqual({ key: 'ABCD-1234', lastLogid: 0, lastPullAt: null });
    savePosition(3, 7, 40, 1000);
    savePosition(3, 7, 12, 2000);
    expect(readDeviceKey(3, 7)).toEqual({ key: 'ABCD-1234', lastLogid: 40, lastPullAt: 2000 });
    expect(readDeviceKey(3, 8)).toBeNull();
  });

  it('forgets one link on Remove or a 404, and every link on sign-out', () => {
    saveDeviceKey(3, 7, { key: 'A', lastLogid: 0, lastPullAt: null });
    saveDeviceKey(3, 8, { key: 'B', lastLogid: 0, lastPullAt: null });
    saveDeviceKey(4, 9, { key: 'C', lastLogid: 0, lastPullAt: null });
    localStorage.setItem('wa.playground.draft', 'keep');
    forgetDeviceKey(3, 7);
    expect(readDeviceKey(3, 7)).toBeNull();
    expect(readDeviceKey(3, 8)).not.toBeNull();
    forgetQrzKeys();
    expect(Object.keys(localStorage)).toEqual(['wa.playground.draft']);
  });

  it('says the key isn’t remembered when storage refuses', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(saveDeviceKey(3, 7, { key: 'A', lastLogid: 0, lastPullAt: null })).toEqual({ remembered: false });
    expect(readDeviceKey(3, 7)).toBeNull();
    expect(() => forgetQrzKeys()).not.toThrow();
  });

  it('ignores a damaged entry', () => {
    localStorage.setItem('wa.qrz.3.7', '{not json');
    expect(readDeviceKey(3, 7)).toBeNull();
    localStorage.setItem('wa.qrz.3.7', JSON.stringify({ key: 'A', lastLogid: -4 }));
    expect(readDeviceKey(3, 7)).toEqual({ key: 'A', lastLogid: 0, lastPullAt: null });
  });
});

describe('040: keys follow the account through a primary switch (research R10)', () => {
  const k = { key: 'ABCD-1234-EF56-7890', lastLogid: 41, lastPullAt: 1_799_000_000 };
  beforeEach(() => localStorage.clear());

  it('a key saved under the registered callsign is still found after a switch', () => {
    saveDeviceKey('2E0WHQ', 7, k);
    adoptDeviceKeys('2E0WHQ', ['M9WHQ']);
    expect(readDeviceKey('2E0WHQ', 7)).toEqual(k);
  });

  it('a key saved under another of the account’s callsigns moves to the registered one, once', () => {
    saveDeviceKey('M9WHQ', 7, k);
    saveDeviceKey('M9WHQ', 8, { ...k, lastLogid: 3 });
    adoptDeviceKeys('2E0WHQ', ['M9WHQ', '2E0WHQ']);
    expect(readDeviceKey('2E0WHQ', 7)).toEqual(k);
    expect(readDeviceKey('2E0WHQ', 8)).toEqual({ ...k, lastLogid: 3 });
    expect(localStorage.getItem(deviceKeyName('M9WHQ', 7))).toBeNull();
    expect(localStorage.getItem(deviceKeyName('M9WHQ', 8))).toBeNull();
  });

  it('never overwrites a key already under the registered callsign, and leaves other members alone', () => {
    saveDeviceKey('2E0WHQ', 7, k);
    saveDeviceKey('M9WHQ', 7, { ...k, key: 'OTHER' });
    saveDeviceKey('G4OED', 7, { ...k, key: 'SOMEONE-ELSE' });
    adoptDeviceKeys('2E0WHQ', ['M9WHQ']);
    expect(readDeviceKey('2E0WHQ', 7)).toEqual(k);
    expect(readDeviceKey('G4OED', 7)?.key).toBe('SOMEONE-ELSE');
  });

  it('forgetQrzKeys still clears them', () => {
    saveDeviceKey('M9WHQ', 7, k);
    adoptDeviceKeys('2E0WHQ', ['M9WHQ']);
    forgetQrzKeys();
    expect(readDeviceKey('2E0WHQ', 7)).toBeNull();
  });
});
