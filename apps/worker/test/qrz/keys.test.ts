/** 032 T014: sealing a kept key, the salted hash and the tail (research R4, R5; FR-003, FR-004). */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { WorkerEnv } from '../../src/env.js';
import { keyHash, keyTail, normaliseKey, openKey, sealKey, siteKeysOn } from '../../src/qrz/keys.js';

const E = env as unknown as WorkerEnv;
const KEY = 'abcd-1234-efgh-5678';

describe('QRZ keys', () => {
  it('seals a key for one link only', async () => {
    const sealed = await sealKey(E, 7, KEY);
    expect(sealed).not.toContain('ABCD');
    expect(await openKey(E, { id: 7, sealed_key: sealed })).toBe('ABCD-1234-EFGH-5678');
    await expect(openKey(E, { id: 8, sealed_key: sealed })).rejects.toThrow();
  });

  it('hashes the normalised key with the installation salt, 64 hex', async () => {
    const h = await keyHash(E, KEY);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await keyHash(E, '  ABCD-1234-EFGH-5678 ')).toBe(h);
    expect(await keyHash({ ...E, IP_HASH_SALT: 'other' }, KEY)).not.toBe(h);
  });

  it('keeps the last four characters for the page', () => {
    expect(keyTail(KEY)).toBe('5678');
  });

  it('accepts 8–64 letters, digits and dashes', () => {
    expect(normaliseKey(' abcd-1234 ')).toBe('ABCD-1234');
    for (const bad of ['short', 'x'.repeat(65), 'ABCD 1234 EFGH', 'ABCD_1234', 42, null]) expect(normaliseKey(bad)).toBeNull();
  });

  it('offers keys on the site only when the secret is set', () => {
    expect(siteKeysOn(E)).toBe(true);
    expect(siteKeysOn({})).toBe(false);
  });
});
